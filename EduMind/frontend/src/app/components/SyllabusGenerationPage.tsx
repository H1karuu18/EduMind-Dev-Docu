import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Chip, MenuItem, Paper, Select, TextField, Typography } from '@mui/material';
import { getSupabaseClient, hasSupabaseConfig } from '../supabase';

type Week = { week: string; topics: string; exam?: boolean };
type CO = { id: string; statement: string; alignment: string; weeks: string[]; evidence: string };
type Lesson = { week: string; title: string; description: string; activities: string; outcomes: string; coAlignment: string; materials: string; deliverables: string; assessment: string };

const seedOutcomes: CO[] = [
  { id: 'C1', statement: 'Introduction to RPA and low-code platforms; design and build automation solutions across business applications', alignment: 'IT05, IT07, CS05, CS06', weeks: [], evidence: '' },
  { id: 'C2', statement: 'Design and develop RPA solutions using low-code and rapid application development tools', alignment: 'IT05, IT07, CS05, CS06', weeks: [], evidence: '' },
  { id: 'C3', statement: 'Automate business processes across web, desktop, and mobile platforms to improve efficiency', alignment: 'IT05, IT07, CS05, CS06', weeks: [], evidence: '' },
  { id: 'C4', statement: 'Evaluate existing applications against end-user needs using given criteria', alignment: 'IT04, CS02', weeks: [], evidence: '' },
  { id: 'C5', statement: 'Integrate RPA workflows with existing systems and contribute to digital transformation', alignment: 'IT05, IT07, CS05, CS06', weeks: [], evidence: '' },
  { id: 'C6', statement: 'Implement common best practices in developing solutions', alignment: 'IT05, IT07, CS05, CS06', weeks: [], evidence: '' },
];

const seedWeeks: Week[] = [
  { week: 'W1', topics: 'Course overview and expectations; Introduction to RPA; low-code and no-code development' },
  { week: 'W2', topics: 'Rapid Application Development tool; OutSystems overview and Service Studio' },
  { week: 'W3', topics: 'Modeling data; Reactive UI development; Actions and flows' },
  { week: 'W4', topics: 'Aggregates 101; Building screens with data' },
  { week: 'W5', topics: 'Modeling data relationships; Data model integrity' },
  { week: 'W6', topics: 'Project proposal development' },
  { week: 'W7', topics: 'MIDTERM EXAMINATION', exam: true },
  { week: 'W8', topics: 'Developing MVP application' },
  { week: 'W9', topics: 'Technical design and documentation; implementing best practices' },
  { week: 'W10', topics: 'OutSystems platform best practices; team collaboration' },
  { week: 'W11', topics: 'Evaluate training course outcomes; implementing best practices' },
  { week: 'W12', topics: 'Preparing pitch demo; MVP evaluation' },
  { week: 'W13', topics: 'FINAL PROJECT PRESENTATION', exam: true },
];

export default function SyllabusGenerationPage() {
  const [documents, setDocuments] = useState<any[]>([]);
  const [selected, setSelected] = useState('');
  const [weeks, setWeeks] = useState<Week[]>(seedWeeks);
  const [outcomes, setOutcomes] = useState<CO[]>(seedOutcomes);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    if (!hasSupabaseConfig()) {
      setDocuments([{ id: 'seed-rpasyst', title: 'RPASYST — RPA Systems' }]);
      setSelected('seed-rpasyst');
      return;
    }
    const client = getSupabaseClient();
    void client.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const { data: rows } = await client.from('academic_documents').select('id,title,content,status').order('updated_at', { ascending: false });
      const available = rows ?? [];
      setDocuments(available);
      if (available[0]) setSelected(available[0].id);
    });
  }, []);

  useEffect(() => {
    const doc = documents.find((item) => item.id === selected);
    if (!doc?.content) return;
    if (Array.isArray(doc.content.weeks)) setWeeks(doc.content.weeks);
    if (Array.isArray(doc.content.courseOutcomes)) setOutcomes(doc.content.courseOutcomes);
  }, [selected, documents]);

  const uncovered = useMemo(() =>
    outcomes.filter((outcome) => !outcome.weeks.length).map((outcome) => outcome.id),
  [outcomes]);

  const generate = async () => {
    setBusy(true);
    setError('');
    setAccepted(false);
    try {
      const client = hasSupabaseConfig() ? getSupabaseClient() : null;
      const token = client ? (await client.auth.getSession()).data.session?.access_token : '';
      const response = await fetch('/api/generate-syllabus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          syllabusId: selected,
          course: { code: 'RPASYST', name: 'RPA Systems', description: 'RPA and low-code systems for business process automation', units: '3', prerequisite: 'None' },
          courseOutcomes: outcomes,
          weeks,
        }),
      });
      if (!response.ok) throw new Error((await response.json()).error || 'Generation failed');
      const data = await response.json();
      setOutcomes(data.courseOutcomes ?? outcomes);
      setLessons(data.lessons ?? []);
    } catch (generationError) {
      setError(generationError instanceof Error ? generationError.message : 'Generation failed');
    } finally {
      setBusy(false);
    }
  };

  const saveRevision = async () => {
    if (!accepted) return;
    if (!hasSupabaseConfig()) {
      setError('Revision saving requires Supabase configuration.');
      return;
    }
    const client = getSupabaseClient();
    const { data: auth } = await client.auth.getUser();
    if (!auth.user) return;
    const { data: revisions } = await client.from('document_revisions').select('revision_number').eq('document_id', selected).order('revision_number', { ascending: false }).limit(1);
    const next = ((revisions?.[0]?.revision_number as number) ?? 0) + 1;
    const { error: revisionError } = await client.from('document_revisions').insert({
      document_id: selected,
      author_id: auth.user.id,
      revision_number: next,
      content: { courseOutcomes: outcomes, weeks, lessons },
      change_summary: 'Accepted Gemini syllabus generation draft',
    });
    if (revisionError) setError(revisionError.message);
    else setError('Accepted values saved as a new revision.');
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F8F9FA] px-6 py-6">
      <div className="mx-auto max-w-7xl">
        <Typography variant="h5" fontWeight={700}>Syllabus Generation</Typography>
        <Typography variant="body2" color="text.secondary" mb={3}>AI output is advisory until you accept and save it.</Typography>
        {error && <Alert severity={error.includes('saved') ? 'success' : 'error'} sx={{ mb: 2 }}>{error}</Alert>}
        <Paper sx={{ p: 3, mb: 3 }}>
          <Typography fontWeight={700} mb={2}>Select syllabus</Typography>
          <Select fullWidth size="small" value={selected} onChange={(e) => setSelected(e.target.value)}>
            {documents.map((doc) => <MenuItem key={doc.id} value={doc.id}>{doc.title}</MenuItem>)}
          </Select>
        </Paper>

        <Paper sx={{ p: 3, mb: 3 }}>
          <Typography fontWeight={700} mb={2}>Weekly topics</Typography>
          {weeks.map((week, index) => (
            <div key={week.week} className="grid gap-2 border-b py-3 md:grid-cols-[70px_1fr_140px]">
              <Chip label={week.week} />
              <TextField size="small" value={week.topics} onChange={(e) => setWeeks((rows) => rows.map((row, i) => i === index ? { ...row, topics: e.target.value } : row))} />
              <Button size="small" onClick={() => setWeeks((rows) => rows.map((row, i) => i === index ? { ...row, exam: !row.exam } : row))}>{week.exam ? 'Remove milestone' : 'Mark milestone'}</Button>
            </div>
          ))}
          <div className="flex gap-2 mt-3">
            <Button variant="outlined" onClick={() => setWeeks((rows) => [...rows, { week: `W${rows.length + 1}`, topics: '' }])}>Add week</Button>
          </div>
        </Paper>

        <div className="flex gap-3 mb-3">
          <Button variant="contained" disabled={busy} onClick={generate}>{busy ? 'Generating…' : 'Generate'}</Button>
          {lessons.length > 0 && <Button variant="outlined" onClick={() => setAccepted(true)}>{accepted ? 'Accepted for review' : 'Accept generated draft'}</Button>}
          {accepted && <Button variant="contained" color="success" onClick={saveRevision}>Save to syllabus</Button>}
        </div>

        {uncovered.length > 0 && (
          <Alert severity="warning" sx={{ mb: 3 }}>
            Uncovered course outcomes: {uncovered.join(', ')}. <Button size="small" onClick={generate}>Regenerate uncovered weeks</Button>
          </Alert>
        )}

        <Paper sx={{ p: 3, mb: 3, overflowX: 'auto' }}>
          <Typography fontWeight={700} mb={2}>Course Outcomes</Typography>
          <table className="w-full text-sm">
            <thead><tr className="border-b"><th className="p-2 text-left">CO ID</th><th className="p-2 text-left">Statement</th><th className="p-2 text-left">Graduate Outcomes</th><th className="p-2 text-left">Weeks</th><th className="p-2 text-left">Evidence</th></tr></thead>
            <tbody>{outcomes.map((co) => <tr key={co.id} className="border-b"><td className="p-2">{co.id}</td><td className="p-2">{co.statement}</td><td className="p-2">{co.alignment}</td><td className="p-2">{co.weeks.join(', ') || 'Uncovered'}</td><td className="p-2">{co.evidence || '—'}</td></tr>)}</tbody>
          </table>
        </Paper>

        {lessons.length > 0 && (
          <Paper sx={{ p: 3 }}>
            <Typography fontWeight={700} mb={2}>Lesson plan roadmap</Typography>
            {lessons.map((lesson) => (
              <div key={lesson.week} className="border-l-4 border-[#1E3A5F] pl-4 py-3 mb-3">
                <Typography fontWeight={700}>{lesson.week} — {lesson.title}</Typography>
                <Typography variant="body2">{lesson.description}</Typography>
                <Typography variant="caption" display="block">Activities: {lesson.activities}</Typography>
                <Typography variant="caption" display="block">CO: {lesson.coAlignment}</Typography>
                <Typography variant="caption" display="block">Materials (suggested, verify before use): {lesson.materials}</Typography>
              </div>
            ))}
          </Paper>
        )}
      </div>
    </div>
  );
}
