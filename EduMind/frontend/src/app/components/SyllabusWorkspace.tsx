import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Button, CircularProgress,
  MenuItem, Paper, Select, TextField, Typography,
} from '@mui/material';
import { ChevronDown } from 'lucide-react';
import AIKnowledgeSession from './AIKnowledgeSession';
import { getSupabaseClient, hasSupabaseConfig } from '../supabase';

type OutlineRow = {
  week: number;
  topics: string[];
  learning_activities: string[];
  learning_outcomes: string[];
  co_clo_aligned: string[];
  instructional_materials: string[];
  deliverables_outcomes: string[];
  assessment: string[];
  is_milestone: boolean;
};
type AssessmentItem = { assessment: string; weight: number };
type SessionMaterial = { id: string; name: string; status: string };
type SyllabusContent = {
  course: Record<string, string>;
  course_outcomes: Array<{ id: string; statement: string; alignment: string; weeks: string[]; evidence: string }>;
  assessment_plan: AssessmentItem[];
  course_outline: OutlineRow[];
};
type GeneratedSyllabus = Pick<SyllabusContent, 'course_outcomes' | 'assessment_plan' | 'course_outline'>;

const EMPTY_CONTENT: SyllabusContent = {
  course: {},
  course_outcomes: [],
  assessment_plan: [],
  course_outline: [],
};

const COLUMNS: Array<{ key: keyof OutlineRow; label: string }> = [
  { key: 'topics', label: 'Topics' },
  { key: 'learning_activities', label: 'Learning Activities' },
  { key: 'learning_outcomes', label: 'Learning Outcomes' },
  { key: 'co_clo_aligned', label: 'CO / CLO Aligned To' },
  { key: 'instructional_materials', label: 'Instructional Materials' },
  { key: 'deliverables_outcomes', label: 'Deliverables / Outcomes' },
  { key: 'assessment', label: 'Assessment' },
];

export default function SyllabusWorkspace({ syllabusId }: { syllabusId: string }) {
  const navigate = useNavigate();
  const [content, setContent] = useState<SyllabusContent>(EMPTY_CONTENT);
  const [title, setTitle] = useState('');
  const [documentStatus, setDocumentStatus] = useState('draft');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [pendingSuggestion, setPendingSuggestion] = useState<GeneratedSyllabus | null>(null);
  const [commitMessage, setCommitMessage] = useState('');
  const [reviewers, setReviewers] = useState<Array<{ user_id: string; full_name: string; email: string }>>([]);
  const [reviewerId, setReviewerId] = useState('');
  const [sessionMaterials, setSessionMaterials] = useState<SessionMaterial[]>([]);

  useEffect(() => {
    let active = true;
    if (!hasSupabaseConfig()) {
      setMessage('Supabase is not configured for this deployment.');
      setLoading(false);
      return;
    }
    const client = getSupabaseClient();
    void Promise.all([
      client.from('academic_documents')
        .select('title,content,status')
        .eq('id', syllabusId)
        .single(),
      client.from('resources')
        .select('id,title,storage_path')
        .eq('attached_syllabus_id', syllabusId)
        .order('created_at', { ascending: true }),
    ]).then(([documentResult, materialsResult]) => {
        if (!active) return;
        if (documentResult.error) setMessage(documentResult.error.message);
        else if (documentResult.data) {
          setTitle(documentResult.data.title);
          setDocumentStatus(documentResult.data.status);
          setContent({ ...EMPTY_CONTENT, ...documentResult.data.content });
        }
        if (materialsResult.error) setMessage(materialsResult.error.message);
        else setSessionMaterials((materialsResult.data ?? []).map((item) => ({
          id: item.id,
          name: item.title,
          status: 'indexed',
        })));
        setLoading(false);
      });
    return () => { active = false; };
  }, [syllabusId]);

  useEffect(() => {
    if (!hasSupabaseConfig() || documentStatus !== 'draft' && documentStatus !== 'returned') return;
    void getSupabaseClient().rpc('list_syllabus_reviewers', { target_syllabus_id: syllabusId })
      .then(({ data, error }) => {
        if (error) setMessage(error.message);
        else setReviewers((data as typeof reviewers) ?? []);
      });
  }, [syllabusId, documentStatus]);

  const weightTotal = content.assessment_plan.reduce((sum, item) => sum + Number(item.weight || 0), 0);
  const oldReferences = content.course_outline.flatMap((row) => row.instructional_materials)
    .filter((material) => [...material.matchAll(/\b(19|20)\d{2}\b/g)]
      .some((match) => Number(match[0]) < new Date().getFullYear() - 5));
  const completion = useMemo(() => {
    const checks = [
      Boolean(content.course.code && content.course.name && content.course.term && content.course.units),
      content.course_outcomes.length > 0 && content.course_outcomes.every((outcome) => outcome.weeks.length > 0),
      content.course_outline.length > 0 && content.course_outline.every((row) =>
        row.topics.length && row.learning_activities.length && row.learning_outcomes.length &&
        row.co_clo_aligned.length && row.instructional_materials.length &&
        row.deliverables_outcomes.length && row.assessment.length),
      weightTotal === 100,
    ];
    return Math.round(checks.filter(Boolean).length / checks.length * 100);
  }, [content, weightTotal]);

  const updateRow = (rowIndex: number, key: keyof OutlineRow, value: string) => {
    setContent((current) => ({
      ...current,
      course_outline: current.course_outline.map((row, index) =>
        index === rowIndex
          ? {
              ...row,
              [key]: value.split('\n')
                .map((item) => item.replace(/^\s*•\s*/, '').trim())
                .filter(Boolean),
            }
          : row),
    }));
  };

  const persist = async (summary: string) => {
    if (!hasSupabaseConfig()) return setMessage('Supabase is not configured.');
    if (!commitMessage.trim()) return setMessage('Enter a commit message before saving this revision.');
    setSaving(true);
    setMessage('');
    try {
      const { data, error: revisionError } = await getSupabaseClient().rpc('commit_syllabus_revision', {
        target_syllabus_id: syllabusId,
        new_content: content,
        commit_message: `${summary}: ${commitMessage.trim()}`,
      });
      if (revisionError) throw revisionError;
      setMessage(`Saved revision ${data}.`);
      setCommitMessage('');
    } catch (saveError) {
      setMessage(saveError instanceof Error ? saveError.message : 'Could not save this syllabus.');
    } finally {
      setSaving(false);
    }
  };

  const submitForReview = async () => {
    if (completion !== 100) {
      setMessage('Complete all required course information, outcomes, outline fields, and 100% assessment weights before submitting.');
      return;
    }
    if (!reviewerId) {
      setMessage('Choose a Reviewer before submitting.');
      return;
    }
    const { data, error: submitError } = await getSupabaseClient().rpc('submit_syllabus_for_review', {
      target_syllabus_id: syllabusId,
      assigned_reviewer_id: reviewerId,
    });
    if (submitError) setMessage(submitError.message);
    else {
      setDocumentStatus('submitted');
      setMessage(`Submitted for review. Submission ID: ${data}`);
    }
  };

  const refineWithAI = async (instruction: string) => {
    if (!hasSupabaseConfig()) throw new Error('Supabase is not configured for this deployment.');
    const client = getSupabaseClient();
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    const token = sessionData.session?.access_token;
    if (!token) throw new Error('Sign in before requesting a syllabus refinement.');

    const response = await fetch('/api/generate-syllabus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        syllabusId,
        course: {
          code: content.course.code ?? '',
          name: content.course.name ?? '',
          description: content.course.description ?? '',
          units: content.course.units ?? '',
          prerequisite: content.course.prerequisite ?? '',
          section: content.course.section ?? '',
          term: content.course.term ?? '',
        },
        courseOutcomes: content.course_outcomes,
        weeks: content.course_outline.map((row) => ({
          week: row.week,
          topics: row.topics,
          is_milestone: row.is_milestone,
        })),
        revisionInstruction: instruction,
      }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not generate the requested refinement.');
    setPendingSuggestion(result as GeneratedSyllabus);
    return 'A full-outline refinement is ready for review in the builder. Accept it there to replace the current draft; nothing has been saved yet.';
  };

  if (loading) {
    return <div className="flex min-h-[50vh] items-center justify-center"><CircularProgress /></div>;
  }

  return (
    <div className="h-[calc(100vh-4rem)] overflow-hidden bg-[#F8F9FA]">
      <div className="grid h-full min-h-0 grid-cols-1 xl:grid-cols-[minmax(0,2fr)_minmax(340px,1fr)]">
        <main className="min-h-0 overflow-y-auto p-4 lg:p-6">
          <div className="mx-auto max-w-6xl">
            <div className="mb-4">
              <Typography variant="h5" fontWeight={700}>Lesson Plan Builder</Typography>
              <TextField fullWidth variant="standard" value={title} onChange={(event) => setTitle(event.target.value)} InputProps={{ readOnly: documentStatus === 'submitted' }} sx={{ mt: 1 }} />
            </div>
            {message && <Alert severity={message.startsWith('Saved') ? 'success' : 'info'} sx={{ mb: 2 }}>{message}</Alert>}
            {documentStatus === 'submitted' && <Alert severity="info" sx={{ mb: 2 }}>Submitted for review. Editing is unavailable while the syllabus is submitted.</Alert>}
            {oldReferences.length > 0 && <Alert severity="warning" sx={{ mb: 2 }}>Some suggested materials mention dates more than five years old. Verify them before use.</Alert>}
            {pendingSuggestion && (
              <Alert
                severity="info"
                sx={{ mb: 2 }}
                action={
                  <div className="flex gap-1">
                    <Button color="inherit" size="small" onClick={() => {
                      setContent((current) => ({ ...current, ...pendingSuggestion }));
                      setPendingSuggestion(null);
                    }}>Accept</Button>
                    <Button color="inherit" size="small" onClick={() => setPendingSuggestion(null)}>Reject</Button>
                  </div>
                }
              >
                AI refinement suggested. Review it before applying it to the draft.
              </Alert>
            )}

            <Paper sx={{ p: 2, mb: 2 }}>
              <Typography fontWeight={700} mb={1}>Course Information</Typography>
              <div className="grid gap-2 sm:grid-cols-4">
                {[
                  ['Subject Code', 'code'], ['Section', 'section'], ['Term', 'term'], ['Units', 'units'],
                ].map(([label, key]) => (
                  <TextField
                    key={key}
                    size="small"
                    label={label}
                    value={content.course[key] ?? ''}
                    disabled={documentStatus === 'submitted'}
                    onChange={(event) => setContent((current) => ({
                      ...current,
                      course: { ...current.course, [key]: event.target.value },
                    }))}
                  />
                ))}
              </div>
            </Paper>

            <Accordion sx={{ mb: 2 }}>
              <AccordionSummary expandIcon={<ChevronDown size={18} />}>
                <Typography fontWeight={700}>Learning Objectives and CO mappings</Typography>
              </AccordionSummary>
              <AccordionDetails>
                <div className="space-y-3">
                  {content.course_outcomes.map((outcome, outcomeIndex) => (
                    <div key={outcome.id} className="rounded border border-slate-200 p-3">
                      <Typography fontWeight={700}>{outcome.id}</Typography>
                      <TextField
                        fullWidth multiline size="small" label="Outcome statement"
                        value={outcome.statement}
                        disabled={documentStatus === 'submitted'}
                        onChange={(event) => setContent((current) => ({
                          ...current,
                          course_outcomes: current.course_outcomes.map((item, index) => index === outcomeIndex ? { ...item, statement: event.target.value } : item),
                        }))}
                        sx={{ my: 1 }}
                      />
                      <TextField
                        fullWidth size="small" label="Graduate outcomes alignment"
                        value={outcome.alignment}
                        disabled={documentStatus === 'submitted'}
                        onChange={(event) => setContent((current) => ({
                          ...current,
                          course_outcomes: current.course_outcomes.map((item, index) => index === outcomeIndex ? { ...item, alignment: event.target.value } : item),
                        }))}
                      />
                      <Typography variant="caption" display="block" mt={1}>Covered in: {outcome.weeks.join(', ')}</Typography>
                    </div>
                  ))}
                </div>
              </AccordionDetails>
            </Accordion>

            <Paper sx={{ p: 2, mb: 2 }}>
              <Typography fontWeight={700} mb={1}>Course Outline</Typography>
              <div className="overflow-x-auto">
                <table className="min-w-[1400px] w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border p-2 text-left">Week</th>
                      {COLUMNS.map((column) => <th key={column.key} className="border p-2 text-left">{column.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {content.course_outline.map((row, rowIndex) => (
                      <tr key={row.week} className={row.is_milestone ? 'bg-amber-50' : 'bg-white'}>
                        <td className="border p-2 align-top">
                          <div className="font-bold">Week {row.week}</div>
                          <Button
                            size="small"
                            disabled={documentStatus === 'submitted'}
                            onClick={() => setContent((current) => ({
                              ...current,
                              course_outline: current.course_outline.map((item, index) =>
                                index === rowIndex ? { ...item, is_milestone: !item.is_milestone } : item),
                            }))}
                          >
                            {row.is_milestone ? 'REMOVE MILESTONE' : 'MARK MILESTONE'}
                          </Button>
                        </td>
                        {COLUMNS.map((column) => (
                          <td key={column.key} className="min-w-40 border p-1 align-top">
                            <TextField
                              fullWidth
                              multiline
                              minRows={2}
                              variant="standard"
                              value={(row[column.key] as string[]).map((item) => `• ${item}`).join('\n')}
                              onChange={(event) => updateRow(rowIndex, column.key, event.target.value)}
                              InputProps={{ readOnly: documentStatus === 'submitted' }}
                              inputProps={{ 'aria-label': `Week ${row.week} ${column.label}, one item per line` }}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Paper>

            <Paper sx={{ p: 2, mb: 2 }}>
              <Typography fontWeight={700} mb={1}>Assessment Plan</Typography>
              {content.assessment_plan.map((item, index) => (
                <div key={`${item.assessment}-${index}`} className="grid grid-cols-[1fr_100px] gap-2 mb-2">
                  <TextField
                    size="small"
                    value={item.assessment}
                    disabled={documentStatus === 'submitted'}
                    onChange={(event) => setContent((current) => ({
                      ...current,
                      assessment_plan: current.assessment_plan.map((entry, row) => row === index ? { ...entry, assessment: event.target.value } : entry),
                    }))}
                  />
                  <TextField
                    size="small"
                    type="number"
                    label="Weight %"
                    value={item.weight}
                    disabled={documentStatus === 'submitted'}
                    onChange={(event) => setContent((current) => ({
                      ...current,
                      assessment_plan: current.assessment_plan.map((entry, row) => row === index ? { ...entry, weight: Number(event.target.value) } : entry),
                    }))}
                  />
                </div>
              ))}
              <Button size="small" disabled={documentStatus === 'submitted'} onClick={() => setContent((current) => ({
                ...current,
                assessment_plan: [...current.assessment_plan, { assessment: '', weight: 0 }],
              }))}>Add assessment</Button>
              <Typography color={weightTotal === 100 ? 'success.main' : 'error.main'}>Total: {weightTotal}% (must equal 100%)</Typography>
            </Paper>

            <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_auto]">
              <TextField
                size="small"
                label="Commit message (required to save)"
                value={commitMessage}
                onChange={(event) => setCommitMessage(event.target.value)}
                disabled={documentStatus === 'submitted'}
              />
              <Select
                size="small"
                displayEmpty
                value={reviewerId}
                onChange={(event) => setReviewerId(event.target.value)}
                disabled={documentStatus === 'submitted'}
              >
                <MenuItem value="" disabled>Select Reviewer</MenuItem>
                {reviewers.map((reviewer) => <MenuItem key={reviewer.user_id} value={reviewer.user_id}>{reviewer.full_name} ({reviewer.email})</MenuItem>)}
              </Select>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 py-4">
              <Button variant="outlined" disabled={saving || documentStatus === 'submitted'} onClick={() => void persist('Saved syllabus draft')}>Save as Draft</Button>
              <Button variant="contained" disabled={saving || documentStatus === 'submitted'} onClick={() => void persist('Committed syllabus version')}>Commit Version</Button>
              <Button variant="contained" color="error" disabled={saving || documentStatus === 'submitted' || completion !== 100 || !reviewerId} onClick={() => void submitForReview()}>Submit for Review</Button>
            </div>
          </div>
        </main>

        <aside className="flex min-h-0 flex-col border-l border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b p-4">
            <Typography fontWeight={700}>Completion Status</Typography>
            <CircularProgress variant="determinate" value={completion} />
            <Typography>{completion}%</Typography>
          </div>
          <div className="min-h-0 flex-1">
            <AIKnowledgeSession
              key={syllabusId}
              syllabusId={syllabusId}
              syllabusTitle={title}
              generatedSyllabusName={`${title} — generated course outline`}
              onRefine={refineWithAI}
              onUploadMaterials={() => navigate('/dashboard', { state: { page: 'activity-bank' } })}
              initialMaterials={sessionMaterials}
            />
          </div>
        </aside>
      </div>
    </div>
  );
}
