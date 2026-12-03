import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const weekSchema = z.object({
  week: z.string().min(1).max(20),
  topics: z.string().min(1).max(3000),
  exam: z.boolean().optional(),
});

const outcomeSchema = z.object({
  id: z.string(),
  statement: z.string(),
  alignment: z.string(),
  weeks: z.array(z.string()),
  evidence: z.string(),
});

const lessonSchema = z.object({
  week: z.string(),
  title: z.string(),
  description: z.string(),
  activities: z.string(),
  outcomes: z.string(),
  coAlignment: z.string(),
  materials: z.string(),
  deliverables: z.string(),
  assessment: z.string(),
});

const requestSchema = z.object({
  syllabusId: z.string().uuid(),
  course: z.object({
    code: z.string().max(30),
    name: z.string().max(200),
    description: z.string().max(4000),
    units: z.string().max(20),
    prerequisite: z.string().max(500),
  }),
  courseOutcomes: z.array(outcomeSchema).max(20),
  weeks: z.array(weekSchema).min(1).max(52),
});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !supabaseUrl || !supabaseKey) return res.status(401).json({ error: 'Authentication required' });

  const supabase = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !userData.user) return res.status(401).json({ error: 'Invalid session' });

  const { data: profile } = await supabase.from('profiles').select('role').eq('auth_user_id', userData.user.id).single();
  if (!profile || !['Educator', 'Reviewer'].includes(profile.role)) {
    return res.status(403).json({ error: 'Only Educators and Reviewers can generate syllabi' });
  }

  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid generation request', details: parsed.error.issues });

  const { syllabusId, course, courseOutcomes, weeks } = parsed.data;
  const { data: syllabus } = await supabase.from('academic_documents').select('id,owner_id').eq('id', syllabusId).maybeSingle();
  if (!syllabus) return res.status(404).json({ error: 'Syllabus not found' });

  const { data: editor } = await supabase
    .from('syllabus_collaborators')
    .select('id')
    .eq('syllabus_id', syllabusId)
    .eq('user_id', userData.user.id)
    .eq('role', 'editor')
    .eq('status', 'accepted')
    .maybeSingle();
  if (syllabus.owner_id !== userData.user.id && !editor) {
    return res.status(403).json({ error: 'Editor access required' });
  }

  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: 'Gemini generation service is not configured' });

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const prompt = `Generate syllabus content from only this data. Exams and presentations are not generated. Every course outcome must be covered by at least one non-exam week. Do not invent citations, URLs, DOIs, or external facts. Mark materials as suggestions that must be verified.\nCourse: ${JSON.stringify(course)}\nExisting course outcomes: ${JSON.stringify(courseOutcomes)}\nWeeks: ${JSON.stringify(weeks)}\nReturn JSON with courseOutcomes and lessons only.`;
    const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
    const result = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'object',
          properties: {
            courseOutcomes: { type: 'array', items: { type: 'object', properties: {
              id: { type: 'string' }, statement: { type: 'string' }, alignment: { type: 'string' },
              weeks: { type: 'array', items: { type: 'string' } }, evidence: { type: 'string' },
            }, required: ['id','statement','alignment','weeks','evidence'] } },
            lessons: { type: 'array', items: { type: 'object', properties: {
              week: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' },
              activities: { type: 'string' }, outcomes: { type: 'string' }, coAlignment: { type: 'string' },
              materials: { type: 'string' }, deliverables: { type: 'string' }, assessment: { type: 'string' },
            }, required: ['week','title','description','activities','outcomes','coAlignment','materials','deliverables','assessment'] } },
          },
          required: ['courseOutcomes','lessons'],
        },
      },
    });

    const parsedJson = z.object({ courseOutcomes: z.array(outcomeSchema), lessons: z.array(lessonSchema) }).safeParse(
      JSON.parse(result.text ?? '{}'),
    );
    if (!parsedJson.success) return res.status(502).json({ error: 'Gemini returned invalid structured data' });

    await supabase.from('audit_entries').insert({
      actor_id: userData.user.id,
      action: 'ai_generation',
      target: syllabusId,
      details: { syllabusId, model },
    });

    return res.status(200).json(parsedJson.data);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gemini generation failed';
    return res.status(502).json({ error: 'Gemini generation could not be completed', details: message });
  }
}
