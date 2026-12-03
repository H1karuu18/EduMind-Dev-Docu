import type { VercelRequest, VercelResponse } from '@vercel/node';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

const requestSchema = z.object({
  syllabusId: z.string().uuid(),
  course: z.object({
    code: z.string().min(1).max(30),
    name: z.string().min(1).max(200),
    description: z.string().max(4000),
    units: z.string().min(1).max(20),
    prerequisite: z.string().max(500),
    section: z.string().max(50),
    term: z.string().max(100),
  }),
  courseOutcomes: z.array(z.object({
    id: z.string(),
    statement: z.string(),
    alignment: z.string(),
    weeks: z.array(z.string()),
    evidence: z.string(),
  })).max(20),
  revisionInstruction: z.string().max(2000).optional(),
  weeks: z.array(z.object({
    week: z.number().int().min(1).max(52),
    topics: z.array(z.string().min(1).max(1000)).min(1).max(20),
    is_milestone: z.boolean(),
  })).min(1).max(52),
  referenceTemplateName: z.string().max(255).optional(),
}).superRefine((request, context) => {
  const weekNumbers = request.weeks.map((week) => week.week);
  if (weekNumbers.some((week, index) => week !== index + 1)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['weeks'],
      message: 'Weeks must be consecutive, unique, and ordered from Week 1',
    });
  }
});

const courseOutcomeSchema = z.object({
  id: z.string().regex(/^C[1-9]\d*$/),
  statement: z.string().min(1),
  alignment: z.string(),
  weeks: z.array(z.string()).min(1),
  evidence: z.string().min(1),
});

const outlineRowSchema = z.object({
  week: z.number().int().min(1),
  topics: z.array(z.string().min(1)).min(1),
  learning_activities: z.array(z.string().min(1)).min(1),
  learning_outcomes: z.array(z.string().min(1)).min(1),
  co_clo_aligned: z.array(z.string().regex(/^C[1-9]\d*$/)).min(1),
  instructional_materials: z.array(z.string().min(1)).min(1),
  deliverables_outcomes: z.array(z.string().min(1)).min(1),
  assessment: z.array(z.string().min(1)).min(1),
  is_milestone: z.boolean(),
});

const assessmentPlanItemSchema = z.object({
  assessment: z.string().min(1),
  weight: z.number().min(0).max(100),
});

const responseSchema = z.object({
  course_outcomes: z.array(courseOutcomeSchema).min(1).max(20),
  assessment_plan: z.array(assessmentPlanItemSchema).min(1),
  course_outline: z.array(outlineRowSchema).min(1).max(52),
});

const responseSchemaForGemini = {
  type: 'OBJECT',
  properties: {
    course_outcomes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          statement: { type: 'STRING' },
          alignment: { type: 'STRING' },
          weeks: { type: 'ARRAY', items: { type: 'STRING' } },
          evidence: { type: 'STRING' },
        },
        required: ['id', 'statement', 'alignment', 'weeks', 'evidence'],
      },
    },
    assessment_plan: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          assessment: { type: 'STRING' },
          weight: { type: 'NUMBER' },
        },
        required: ['assessment', 'weight'],
      },
    },
    course_outline: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          week: { type: 'INTEGER' },
          topics: { type: 'ARRAY', items: { type: 'STRING' } },
          learning_activities: { type: 'ARRAY', items: { type: 'STRING' } },
          learning_outcomes: { type: 'ARRAY', items: { type: 'STRING' } },
          co_clo_aligned: { type: 'ARRAY', items: { type: 'STRING' } },
          instructional_materials: { type: 'ARRAY', items: { type: 'STRING' } },
          deliverables_outcomes: { type: 'ARRAY', items: { type: 'STRING' } },
          assessment: { type: 'ARRAY', items: { type: 'STRING' } },
          is_milestone: { type: 'BOOLEAN' },
        },
        required: [
          'week',
          'topics',
          'learning_activities',
          'learning_outcomes',
          'co_clo_aligned',
          'instructional_materials',
          'deliverables_outcomes',
          'assessment',
          'is_milestone',
        ],
      },
    },
  },
  required: ['course_outcomes', 'assessment_plan', 'course_outline'],
} as const;

const SYSTEM_INSTRUCTION = `
You are an expert Higher Education Curriculum Architect for the School of Computing and Information Technologies.
Generate an institutional syllabus course outcomes table, an assessment plan, and a complete weekly course outline.
Use only the supplied course information, outcomes, and topics. Do not invent URLs, citations, DOIs, external facts, or named resources. Instructional materials must be generic suggestions marked "Suggested — verify before use".

Return every input week exactly once, in ascending order. Preserve milestone weeks for examinations and project presentations, mark is_milestone=true, and do not replace their milestone topics with lecture topics. Every one of the nine fields for each outline row must be present. The outline has eight display columns; is_milestone is row metadata for the week-cell toggle.
Number outcomes sequentially C1, C2, C3, etc. Each outcome must be covered by at least one non-milestone week, and each week's CO alignment must match its stated learning outcomes.
Use measurable Bloom's Taxonomy verbs in course outcomes and session learning outcomes. Write every learning_outcomes item as a complete measurable statement beginning with "At the end of the session, students are expected to".
Use suitable activities such as lectures with demonstrations, guided video review, discussion, and hands-on coding labs, grounded in the supplied topics.
Provide assessment_plan entries whose numeric weights total exactly 100.
Return JSON matching the response schema exactly.
`;

const responseSchemaValidator = responseSchema.superRefine((output, context) => {
  const totalWeight = output.assessment_plan.reduce((sum, item) => sum + item.weight, 0);
  if (Math.abs(totalWeight - 100) > 0.000001) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Assessment plan weights must total exactly 100%' });
  }
});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const token = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : '';
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !supabaseUrl || !supabaseKey) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !userData.user) return res.status(401).json({ error: 'Invalid session' });

  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid generation request', details: parsed.error.issues });
  }

  const { syllabusId, course, courseOutcomes, weeks, referenceTemplateName, revisionInstruction } = parsed.data;
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('auth_user_id', userData.user.id)
    .single();submit-syllabus
  if (profileError || !profile || !['Educator', 'Reviewer'].includes(profile.role)) {
    return res.status(403).json({ error: 'Only Educators and Reviewers can generate syllabi' });
  }

  const { data: syllabus } = await supabase
    .from('academic_documents')
    .select('id,owner_id')
    .eq('id', syllabusId)
    .maybeSingle();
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

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'Gemini generation service is not configured' });

  try {
    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
    const prompt = [
      `Course details: ${JSON.stringify(course)}`,
      `Existing course outcomes (preserve statements when supplied): ${JSON.stringify(courseOutcomes)}`,
      `Weekly topics and milestone designations: ${JSON.stringify(weeks)}`,
      revisionInstruction ? `Educator refinement request: ${revisionInstruction}` : '',
      referenceTemplateName ? `Reference template uploaded by the educator: ${referenceTemplateName}. Use only its provided filename as context; do not infer its contents.` : '',
    ].filter(Boolean).join('\n\n');

    const generated = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: responseSchemaForGemini,
      },
    });

    let json: unknown;
    try {
      json = JSON.parse(generated.text ?? '');
    } catch {
      return res.status(502).json({ error: 'Gemini returned invalid JSON' });
    }

    const validated = responseSchemaValidator.safeParse(json);
    if (!validated.success) {
      return res.status(502).json({ error: 'Gemini returned invalid syllabus data', details: validated.error.issues });
    }

    const requestedWeeks = weeks.map((week) => week.week);
    const generatedWeeks = validated.data.course_outline.map((row) => row.week);
    if (
      generatedWeeks.length !== requestedWeeks.length ||
      new Set(generatedWeeks).size !== requestedWeeks.length ||
      requestedWeeks.some((week, index) => generatedWeeks[index] !== week)
    ) {
      return res.status(502).json({ error: 'Generated course outline must include each requested week exactly once' });
    }

    if (validated.data.course_outcomes.some((outcome, index) => outcome.id !== `C${index + 1}`)) {
      return res.status(502).json({ error: 'Course outcomes must use sequential IDs starting at C1' });
    }

    const courseOutcomeIds = new Set(validated.data.course_outcomes.map((outcome) => outcome.id));
    const milestoneWeeks = new Set(weeks.filter((week) => week.is_milestone).map((week) => week.week));
    for (const row of validated.data.course_outline) {
      if (row.is_milestone !== milestoneWeeks.has(row.week)) {
        return res.status(502).json({ error: `Milestone designation does not match week ${row.week}` });
      }
      if (row.co_clo_aligned.some((id) => !courseOutcomeIds.has(id))) {
        return res.status(502).json({ error: `Week ${row.week} references an unknown course outcome` });
      }
    }
    for (const outcome of validated.data.course_outcomes) {
      if (!validated.data.course_outline.some((row) => !row.is_milestone && row.co_clo_aligned.includes(outcome.id))) {
        return res.status(502).json({ error: `${outcome.id} is not covered by a non-milestone week` });
      }
    }

    const courseOutline = validated.data.course_outline.map((row) => {
      const requestWeek = weeks.find((week) => week.week === row.week);
      return row.is_milestone && requestWeek
        ? { ...row, topics: requestWeek.topics }
        : row;
    });
    const courseOutcomesWithCoverage = validated.data.course_outcomes.map((outcome) => ({
      ...outcome,
      weeks: courseOutline
        .filter((row) => !row.is_milestone && row.co_clo_aligned.includes(outcome.id))
        .map((row) => `Week ${row.week}`),
    }));

    const { error: auditError } = await supabase.rpc('log_ai_generation', {
      target_syllabus_id: syllabusId,
      model_name: model,
    });
    if (auditError) console.error('Syllabus generation audit insert failed', auditError.message);

    return res.status(200).json({
      ...validated.data,
      course_outcomes: courseOutcomesWithCoverage,
      course_outline: courseOutline,
    });
  } catch (error) {
    console.error('Syllabus generation failed', error instanceof Error ? error.message : 'Unknown Gemini error');
    return res.status(502).json({ error: 'Gemini generation could not be completed. Please try again.' });
  }
}
