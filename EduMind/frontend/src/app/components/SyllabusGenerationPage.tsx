import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Alert, Button, Chip, MenuItem, Paper, Step, StepLabel, Stepper, TextField, Typography,
} from '@mui/material';
import { getSupabaseClient, hasSupabaseConfig } from '../supabase';

type TopicWeek = { week: number; topics: string; is_milestone: boolean };

const INITIAL_WEEKS: TopicWeek[] = Array.from({ length: 14 }, (_, index) => ({
  week: index + 1,
  topics: '',
  is_milestone: index === 6 || index === 13,
}));

const WORKFLOW_STEPS = ['Draft', 'Submitted for Peer Review', 'Pending ED Approval', 'Approved'];

export default function SyllabusGenerationPage() {
  const navigate = useNavigate();
  const [course, setCourse] = useState({
    code: '',
    name: '',
    description: '',
    units: '3',
    prerequisite: 'None',
    section: '',
    term: '',
    academicYear: '',
  });
  const [weeks, setWeeks] = useState<TopicWeek[]>(INITIAL_WEEKS);
  const [templateName, setTemplateName] = useState('');
  const [templatePath, setTemplatePath] = useState('');
  const [templateMimeType, setTemplateMimeType] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const setCourseField = (field: keyof typeof course, value: string) => {
    setCourse((current) => ({ ...current, [field]: value }));
  };
  const hasTopics = useMemo(() => weeks.every((week) => week.topics.trim()), [weeks]);

  const uploadReferenceTemplate = async (file?: File) => {
    if (!file) return;
    const supported = new Set([
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ]);
    if (!supported.has(file.type)) {
      setError('Only PDF, DOCX, and PPTX templates are supported.');
      return;
    }
    if (!hasSupabaseConfig()) {
      setError('Configure Supabase before uploading a reference template.');
      return;
    }
    try {
      const client = getSupabaseClient();
      const { data: auth, error: authError } = await client.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error('Sign in before uploading a reference template.');
      if (templatePath) await client.storage.from('resources').remove([templatePath]);
      const filePath = `${auth.user.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const { error: storageError } = await client.storage.from('resources').upload(filePath, file, {
        contentType: file.type,
        upsert: false,
      });
      if (storageError) throw storageError;
      setTemplateName(file.name);
      setTemplatePath(filePath);
      setTemplateMimeType(file.type);
      setError('');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Reference template upload failed.');
    }
  };

  const generate = async () => {
    setError('');
    if (!hasSupabaseConfig()) {
      setError('Supabase is not configured. Configure the VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY build variables.');
      return;
    }
    if (!course.code.trim() || !course.name.trim() || !course.term.trim() || !hasTopics) {
      setError('Enter the course code, name, term, and at least one topic for every week.');
      return;
    }

    setBusy(true);
    try {
      const client = getSupabaseClient();
      const { data: authData, error: authError } = await client.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('Sign in before creating a syllabus.');
      const { data: profile, error: profileError } = await client.from('profiles')
        .select('institution_id')
        .eq('auth_user_id', authData.user.id)
        .single();
      if (profileError) throw profileError;

      const title = `${course.code.trim()} — ${course.name.trim()}`;
      const initialContent = {
        course: { ...course },
        course_outcomes: [],
        assessment_plan: [],
        course_outline: weeks.map((item) => ({
          week: item.week,
          topics: item.topics.split('\n').map((topic) => topic.trim()).filter(Boolean),
          is_milestone: item.is_milestone,
          learning_activities: [],
          learning_outcomes: [],
          co_clo_aligned: [],
          instructional_materials: [],
          deliverables_outcomes: [],
          assessment: [],
        })),
        reference_template_name: templateName || null,
      };
      const { data: draft, error: createError } = await client
        .from('academic_documents')
        .insert({
          owner_id: authData.user.id,
          institution_id: profile.institution_id,
          title,
          description: course.description,
          document_type: 'syllabus',
          status: 'draft',
          content: initialContent,
          metadata: { term: course.term, academic_year: course.academicYear, section: course.section },
        })
        .select('id')
        .single();
      if (createError) throw createError;

      if (templatePath) {
        const { data: profile, error: profileError } = await client.from('profiles')
          .select('institution_id')
          .eq('auth_user_id', authData.user.id)
          .single();
        if (profileError) throw profileError;
        const { error: resourceError } = await client.from('resources').insert({
          owner_id: authData.user.id,
          institution_id: profile.institution_id,
          attached_syllabus_id: draft.id,
          title: templateName,
          resource_type: 'Syllabus Template',
          description: 'Reference syllabus template uploaded during draft creation',
          storage_path: templatePath,
          metadata: { mime_type: templateMimeType, original_name: templateName },
        });
        if (resourceError) throw resourceError;
      }

      const { data: sessionData } = await client.auth.getSession();
      const response = await fetch('/api/generate-syllabus', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session?.access_token ?? ''}`,
        },
        body: JSON.stringify({
          syllabusId: draft.id,
          course: {
            code: course.code.trim(),
            name: course.name.trim(),
            description: course.description,
            units: course.units,
            prerequisite: course.prerequisite,
            section: course.section,
            term: `${course.term} ${course.academicYear}`.trim(),
          },
          courseOutcomes: [],
          weeks: weeks.map((week) => ({
            week: week.week,
            topics: week.topics.split('\n').map((topic) => topic.trim()).filter(Boolean),
            is_milestone: week.is_milestone,
          })),
          ...(templateName ? { referenceTemplateName: templateName } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Syllabus generation failed.');

      const generatedContent = {
        ...initialContent,
        ...result,
        course: { ...course, term: `${course.term} ${course.academicYear}`.trim() },
      };
      const { error: saveError } = await client
        .from('academic_documents')
        .update({ content: generatedContent })
        .eq('id', draft.id);
      if (saveError) throw saveError;

      const { error: revisionError } = await client.from('document_revisions').insert({
        document_id: draft.id,
        author_id: authData.user.id,
        revision_number: 1,
        content: generatedContent,
        change_summary: 'Generated initial syllabus draft',
      });
      if (revisionError) throw revisionError;

      navigate(`/syllabi/workspace/${draft.id}`, { replace: true });
    } catch (generationError) {
      setError(generationError instanceof Error ? generationError.message : 'Syllabus generation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F8F9FA]">
      <div className="border-b border-[#E2E8F0] bg-white px-8 py-4">
        <Typography variant="h5" fontWeight={700}>New Syllabus &amp; AI Generator</Typography>
        <Typography variant="body2" color="text.secondary">
          Create a draft syllabus, generate its course outcomes and weekly course outline, then review it in the workspace.
        </Typography>
      </div>
      <div className="mx-auto max-w-7xl px-6 py-6">
        {error && <Alert severity="error" sx={{ mb: 3 }}>{error}</Alert>}
        <Paper sx={{ p: 3, mb: 3 }}>
          <Typography variant="subtitle2" color="text.secondary" mb={2}>Workflow</Typography>
          <Stepper activeStep={0} alternativeLabel>
            {WORKFLOW_STEPS.map((step) => <Step key={step}><StepLabel>{step}</StepLabel></Step>)}
          </Stepper>
        </Paper>

        <div className="grid gap-5 lg:grid-cols-2">
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6" fontWeight={700} mb={2}>Course Information</Typography>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Subject Code" value={course.code} onChange={(e) => setCourseField('code', e.target.value)} />
              <TextField label="Course Name" value={course.name} onChange={(e) => setCourseField('name', e.target.value)} />
              <TextField label="Section" value={course.section} onChange={(e) => setCourseField('section', e.target.value)} />
              <TextField label="Units" type="number" value={course.units} onChange={(e) => setCourseField('units', e.target.value)} />
              <TextField label="Term" value={course.term} onChange={(e) => setCourseField('term', e.target.value)} />
              <TextField label="Academic Year" value={course.academicYear} onChange={(e) => setCourseField('academicYear', e.target.value)} />
              <TextField label="Prerequisite" value={course.prerequisite} onChange={(e) => setCourseField('prerequisite', e.target.value)} />
              <TextField label="Course Description" multiline minRows={2} value={course.description} onChange={(e) => setCourseField('description', e.target.value)} />
            </div>
            <div className="mt-4 rounded-lg border border-dashed border-slate-300 p-4">
              <Typography fontWeight={600} mb={1}>Reference syllabus template (optional)</Typography>
              <input
                type="file"
                accept=".pdf,.docx,.pptx"
                onChange={(event) => void uploadReferenceTemplate(event.target.files?.[0])}
              />
              {templateName && <Chip label={templateName} onDelete={() => {
                if (templatePath && hasSupabaseConfig()) void getSupabaseClient().storage.from('resources').remove([templatePath]);
                setTemplateName('');
                setTemplatePath('');
                setTemplateMimeType('');
              }} sx={{ mt: 1 }} />}
              <Typography variant="caption" display="block" color="text.secondary" mt={1}>
                Stored privately in Supabase Storage. Template content extraction is not yet enabled.
              </Typography>
            </div>
            <div className="mt-4 rounded-lg bg-slate-50 p-4">
              <Typography fontWeight={600} mb={1}>Metadata Preview</Typography>
              <Typography variant="body2">{course.code || 'Subject Code'} · {course.name || 'Course Name'}</Typography>
              <Typography variant="body2">{course.units || '—'} units · {course.prerequisite || 'No prerequisite'}</Typography>
              <Typography variant="body2">{course.term} {course.academicYear} · Section {course.section || '—'}</Typography>
              {templateName && <Typography variant="body2">Template: {templateName}</Typography>}
            </div>
          </Paper>

          <Paper sx={{ p: 3 }}>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <Typography variant="h6" fontWeight={700}>Course Outline Topics</Typography>
                <Typography variant="caption" color="text.secondary">Enter one topic per line; mark examination or presentation milestones.</Typography>
              </div>
              <Button variant="outlined" size="small" onClick={() => setWeeks((items) => [...items, { week: items.length + 1, topics: '', is_milestone: false }])}>Add week</Button>
            </div>
            <div className="max-h-[620px] space-y-3 overflow-y-auto pr-1">
              {weeks.map((week, index) => (
                <div key={week.week} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[70px_1fr]">
                  <div className="flex flex-col gap-2">
                    <Chip label={`Week ${week.week}`} />
                    <Button size="small" onClick={() => setWeeks((items) => items.map((item, i) => i === index ? { ...item, is_milestone: !item.is_milestone } : item))}>
                      {week.is_milestone ? 'Remove milestone' : 'Mark milestone'}
                    </Button>
                  </div>
                  <TextField
                    multiline
                    minRows={2}
                    label="Topics"
                    placeholder={week.is_milestone ? 'Midterm examination / Final project presentation' : 'Enter weekly topics'}
                    value={week.topics}
                    onChange={(event) => setWeeks((items) => items.map((item, i) => i === index ? { ...item, topics: event.target.value } : item))}
                  />
                </div>
              ))}
            </div>
            <Button fullWidth variant="contained" onClick={generate} disabled={busy} sx={{ mt: 3, minHeight: 48, textTransform: 'none' }}>
              {busy ? 'Creating draft and generating…' : 'Generate Syllabus'}
            </Button>
          </Paper>
        </div>
      </div>
    </div>
  );
}
