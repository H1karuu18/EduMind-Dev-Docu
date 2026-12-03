import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, Paper, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, TextField, Typography,
} from '@mui/material';
import { getSupabaseClient, hasSupabaseConfig } from '../supabase';

interface QueueItem {
  id: string;
  syllabus_id: string;
  submitted_by: string;
  status: string;
  created_at: string;
  document?: {
    title: string;
    content: {
      course?: { code?: string; name?: string };
      course_outcomes?: Array<{ id: string; statement: string }>;
      course_outline?: Array<{
        week: number;
        topics: string[];
        learning_activities: string[];
        learning_outcomes: string[];
        co_clo_aligned: string[];
        instructional_materials: string[];
        deliverables_outcomes: string[];
        assessment: string[];
        is_milestone: boolean;
      }>;
    };
  };
}

interface EDDashboardProps {
  userName: string;
  onNavigate: (page: string) => void;
}

export default function EDDashboard({ userName }: EDDashboardProps) {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selected, setSelected] = useState<QueueItem | null>(null);
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadQueue = useCallback(async () => {
    if (!hasSupabaseConfig()) {
      setError('Supabase is not configured for this deployment.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const client = getSupabaseClient();
    const { data: auth, error: authError } = await client.auth.getUser();
    if (authError || !auth.user) {
      setError(authError?.message ?? 'Sign in to load assigned submissions.');
      setLoading(false);
      return;
    }
    const { data: submissions, error: submissionsError } = await client
      .from('submissions')
      .select('id,syllabus_id,submitted_by,status,created_at')
      .eq('reviewer_id', auth.user.id)
      .eq('status', 'Submitted')
      .order('created_at', { ascending: true });
    if (submissionsError) {
      setError(submissionsError.message);
      setLoading(false);
      return;
    }
    const records = (submissions ?? []) as Omit<QueueItem, 'document'>[];
    const ids = [...new Set(records.map((record) => record.syllabus_id))];
    const docsResult = ids.length
      ? await client.from('academic_documents').select('id,title,content').in('id', ids)
      : { data: [], error: null };
    if (docsResult.error) setError(docsResult.error.message);
    const byId = new Map((docsResult.data ?? []).map((document) => [document.id, document]));
    setQueue(records.map((record) => ({ ...record, document: byId.get(record.syllabus_id) })));
    setLoading(false);
  }, []);

  useEffect(() => { void loadQueue(); }, [loadQueue]);

  const decide = async (decision: 'Approved' | 'Rejected') => {
    if (!selected) return;
    if (decision === 'Rejected' && !feedback.trim()) {
      setError('Feedback is required to return a syllabus for revision.');
      return;
    }
    setSaving(true);
    setError('');
    const { error: decisionError } = await getSupabaseClient().rpc('decide_syllabus_submission', {
      target_submission_id: selected.id,
      decision,
      feedback: feedback.trim() || null,
    });
    if (decisionError) setError(decisionError.message);
    else {
      setSelected(null);
      setFeedback('');
      await loadQueue();
    }
    setSaving(false);
  };

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-8 py-4">
        <Typography variant="h5" fontWeight={700}>Review Queue</Typography>
        <Typography variant="body2" color="text.secondary">Assigned submissions for {userName}</Typography>
      </div>
      <div className="mx-auto max-w-7xl px-6 py-6">
        {error && <Alert severity="error" sx={{ mb: 3 }} action={<Button color="inherit" size="small" onClick={() => void loadQueue()}>Retry</Button>}>{error}</Alert>}
        <Paper sx={{ p: 2, mb: 3 }}>
          <Typography variant="h4" fontWeight={800}>{loading ? '—' : queue.length}</Typography>
          <Typography variant="body2" color="text.secondary">Submissions awaiting your decision</Typography>
        </Paper>
        {loading ? <div className="flex justify-center p-12"><CircularProgress /></div>
          : queue.length === 0 ? <Paper className="p-12 text-center"><Typography>No submissions are assigned to you.</Typography></Paper>
            : <TableContainer component={Paper}>
              <Table>
                <TableHead><TableRow><TableCell>Course</TableCell><TableCell>Submitted by</TableCell><TableCell>Date</TableCell><TableCell>Status</TableCell><TableCell>Review</TableCell></TableRow></TableHead>
                <TableBody>
                  {queue.map((item) => (
                    <TableRow key={item.id} hover>
                      <TableCell>{item.document?.content?.course?.code || item.document?.title || item.syllabus_id}</TableCell>
                      <TableCell>{item.submitted_by}</TableCell>
                      <TableCell>{new Date(item.created_at).toLocaleString()}</TableCell>
                      <TableCell><Chip size="small" label={item.status} color="info" /></TableCell>
                      <TableCell><Button onClick={() => { setSelected(item); setFeedback(''); }}>Open review</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>}
      </div>

      <Dialog open={Boolean(selected)} onClose={() => !saving && setSelected(null)} maxWidth="xl" fullWidth>
        <DialogTitle>Read-only syllabus review</DialogTitle>
        <DialogContent dividers>
          {selected?.document && (
            <div className="space-y-4">
              <Typography variant="h6">{selected.document.content.course?.code} — {selected.document.content.course?.name}</Typography>
              <Typography variant="subtitle1" fontWeight={700}>Course Outcomes</Typography>
              {(selected.document.content.course_outcomes ?? []).map((outcome) => (
                <Typography key={outcome.id} variant="body2"><strong>{outcome.id}:</strong> {outcome.statement}</Typography>
              ))}
              <Typography variant="subtitle1" fontWeight={700}>Course Outline</Typography>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1200px] border-collapse text-xs">
                  <thead><tr>{['Week', 'Topics', 'Learning Activities', 'Learning Outcomes', 'CO / CLO Aligned To', 'Instructional Materials', 'Deliverables / Outcomes', 'Assessment'].map((column) => <th key={column} className="border p-2 text-left">{column}</th>)}</tr></thead>
                  <tbody>{(selected.document.content.course_outline ?? []).map((row) => (
                    <tr key={row.week} className={row.is_milestone ? 'bg-amber-50' : ''}>
                      <td className="border p-2">Week {row.week}{row.is_milestone ? ' · milestone' : ''}</td>
                      {[row.topics,row.learning_activities,row.learning_outcomes,row.co_clo_aligned,row.instructional_materials,row.deliverables_outcomes,row.assessment]
                        .map((cell, index) => <td key={index} className="border p-2"><ul className="list-disc pl-4">{cell.map((text, i) => <li key={i}>{text}</li>)}</ul></td>)}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <TextField fullWidth multiline minRows={3} label="Reviewer feedback (required when returning)" value={feedback} onChange={(event) => setFeedback(event.target.value)} />
            </div>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelected(null)} disabled={saving}>Close</Button>
          <Button color="warning" onClick={() => void decide('Rejected')} disabled={saving || !feedback.trim()}>Return for revision</Button>
          <Button variant="contained" color="success" onClick={() => void decide('Approved')} disabled={saving}>Approve</Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
