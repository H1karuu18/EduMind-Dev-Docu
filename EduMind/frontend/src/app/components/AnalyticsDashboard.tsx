import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, CircularProgress, MenuItem, Paper, Select, TextField, Typography } from '@mui/material';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { getSupabaseClient, hasSupabaseConfig } from '../supabase';

interface DocumentRecord {
  id: string;
  title: string;
  status: string;
  updated_at: string;
  content: { course?: { code?: string; term?: string } } | null;
}

interface SubmissionRecord {
  status: string;
  created_at: string;
  decided_at: string | null;
  syllabus_id: string;
}

export default function AnalyticsDashboard() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [term, setTerm] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!hasSupabaseConfig()) {
      setError('Supabase is not configured for this deployment.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const client = getSupabaseClient();
    const [documentsResult, submissionsResult] = await Promise.all([
      client.from('academic_documents').select('id,title,status,updated_at,content').order('updated_at', { ascending: false }),
      client.from('submissions').select('syllabus_id,status,created_at,decided_at').order('created_at', { ascending: false }),
    ]);
    if (documentsResult.error) setError(documentsResult.error.message);
    else setDocuments((documentsResult.data as DocumentRecord[]) ?? []);
    if (submissionsResult.error) setError((current) => current || submissionsResult.error.message);
    else setSubmissions((submissionsResult.data as SubmissionRecord[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const terms = useMemo(() => [...new Set(documents
    .map((document) => document.content?.course?.term)
    .filter((value): value is string => Boolean(value)))].sort(), [documents]);
  const filteredDocuments = documents.filter((document) => {
    const matchesTerm = term === 'all' || document.content?.course?.term === term;
    const updated = document.updated_at.slice(0, 10);
    return matchesTerm && (!startDate || updated >= startDate) && (!endDate || updated <= endDate);
  });
  const filteredIds = new Set(filteredDocuments.map((document) => document.id));
  const filteredSubmissions = submissions.filter((submission) => filteredIds.has(submission.syllabus_id));
  const statusCounts = [
    { status: 'Received', count: filteredSubmissions.length },
    { status: 'Pending', count: filteredSubmissions.filter((item) => item.status === 'Submitted').length },
    { status: 'Approved', count: filteredSubmissions.filter((item) => item.status === 'Approved').length },
    { status: 'Returned', count: filteredSubmissions.filter((item) => item.status === 'Rejected').length },
  ];
  const turnaroundHours = filteredSubmissions
    .filter((item) => item.decided_at)
    .map((item) => (new Date(item.decided_at!).getTime() - new Date(item.created_at).getTime()) / 3_600_000)
    .filter((value) => Number.isFinite(value) && value >= 0);
  const averageTurnaround = turnaroundHours.length
    ? (turnaroundHours.reduce((sum, value) => sum + value, 0) / turnaroundHours.length).toFixed(1)
    : '—';

  return (
    <div className="h-full overflow-y-auto bg-[#F8F9FA]">
      <div className="border-b bg-white px-8 py-4">
        <Typography variant="h5" fontWeight={700}>Analytics Dashboard</Typography>
        <Typography variant="body2" color="text.secondary">Live metrics from syllabus and review records</Typography>
      </div>
      <div className="mx-auto max-w-7xl space-y-5 p-6">
        {error && <Alert severity="error" action={<button onClick={() => void load()}>Retry</button>}>{error}</Alert>}
        <Paper sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, p: 2 }}>
          <Select size="small" value={term} onChange={(event) => setTerm(event.target.value)} sx={{ minWidth: 200 }}>
            <MenuItem value="all">All terms</MenuItem>
            {terms.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
          </Select>
          <TextField size="small" type="date" label="From" InputLabelProps={{ shrink: true }} value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          <TextField size="small" type="date" label="To" InputLabelProps={{ shrink: true }} value={endDate} onChange={(event) => setEndDate(event.target.value)} />
        </Paper>
        {loading ? <div className="flex justify-center p-12"><CircularProgress /></div> : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              {[
                ['Documents', filteredDocuments.length],
                ['Received', statusCounts[0].count],
                ['Pending', statusCounts[1].count],
                ['Approved', statusCounts[2].count],
                ['Returned', statusCounts[3].count],
              ].map(([label, value]) => (
                <Paper key={label} sx={{ p: 3 }}>
                  <Typography variant="h4" fontWeight={800}>{value}</Typography>
                  <Typography variant="body2" color="text.secondary">{label}</Typography>
                </Paper>
              ))}
            </div>
            <Paper sx={{ p: 3 }}>
              <Typography fontWeight={700} mb={2}>Submissions by current status</Typography>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={statusCounts}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="status" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#1E3A5F" />
                </BarChart>
              </ResponsiveContainer>
            </Paper>
            <Paper sx={{ p: 3 }}>
              <Typography fontWeight={700}>Average reviewer turnaround</Typography>
              <Typography variant="h4" fontWeight={800} mt={1}>{averageTurnaround}{averageTurnaround !== '—' ? ' hours' : ''}</Typography>
              {filteredDocuments.length === 0 && <Typography color="text.secondary" mt={2}>No activity has been recorded yet.</Typography>}
            </Paper>
          </>
        )}
      </div>
    </div>
  );
}
