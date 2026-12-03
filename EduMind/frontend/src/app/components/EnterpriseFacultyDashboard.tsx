import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Button, Card, CardActions, CardContent, Chip, CircularProgress, Typography,
} from '@mui/material';
import { AlertCircle, Clock, FilePlus2, FileText } from 'lucide-react';
import { getSupabaseClient, hasSupabaseConfig } from '../supabase';

interface DocumentRow {
  id: string;
  title: string;
  description: string | null;
  status: string;
  updated_at: string;
  content: { course?: { code?: string; term?: string; section?: string } } | null;
}

interface EnterpriseFacultyDashboardProps {
  userName: string;
  onNavigate: (page: string) => void;
}

const statusColor = (status: string): 'default' | 'warning' | 'success' | 'info' | 'error' => {
  if (status === 'approved') return 'success';
  if (status === 'submitted' || status === 'in_review') return 'info';
  if (status === 'returned') return 'error';
  return 'default';
};

export default function EnterpriseFacultyDashboard({ userName, onNavigate }: EnterpriseFacultyDashboardProps) {
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);

  const load = useCallback(async () => {
    if (!hasSupabaseConfig()) {
      setError('Supabase is not configured for this deployment.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const client = getSupabaseClient();
    const [documentsResult, authResult] = await Promise.all([
      client.from('academic_documents').select('id,title,description,status,updated_at,content').order('updated_at', { ascending: false }),
      client.auth.getUser(),
    ]);
    if (documentsResult.error) setError(documentsResult.error.message);
    else setDocuments((documentsResult.data as DocumentRow[]) ?? []);
    if (!authResult.error && authResult.data.user) {
      const { count } = await client.from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', authResult.data.user.id)
        .eq('read', false);
      setUnreadCount(count ?? 0);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const counts = {
    submitted: documents.filter((document) => ['submitted', 'in_review'].includes(document.status)).length,
    approved: documents.filter((document) => document.status === 'approved').length,
    drafts: documents.filter((document) => ['draft', 'returned'].includes(document.status)).length,
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F8F9FA]">
      <div className="border-b border-[#E2E8F0] bg-white px-4 py-4 sm:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <Typography variant="h6" fontWeight={700}>Welcome, {userName}</Typography>
          <Button variant="contained" startIcon={<FilePlus2 size={16} />} onClick={() => onNavigate('submit-syllabus')}>New Syllabus</Button>
        </div>
      </div>
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8">
        {error && <Alert severity="error" sx={{ mb: 3 }} action={<Button color="inherit" size="small" onClick={() => void load()}>Retry</Button>}>{error}</Alert>}
        {!error && unreadCount > 0 && (
          <Alert severity="info" sx={{ mb: 3 }} icon={<AlertCircle />}>
            You have {unreadCount} unread notification{unreadCount === 1 ? '' : 's'}.
            <Button size="small" onClick={() => onNavigate('notifications')}>View notifications</Button>
          </Alert>
        )}

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            { label: 'Submitted for review', value: counts.submitted },
            { label: 'Approved', value: counts.approved },
            { label: 'Drafts and returned', value: counts.drafts },
          ].map((item) => (
            <Card key={item.label} variant="outlined">
              <CardContent><Typography variant="h4" fontWeight={800}>{loading ? '—' : item.value}</Typography><Typography variant="body2" color="text.secondary">{item.label}</Typography></CardContent>
            </Card>
          ))}
        </div>

        <div className="mb-4 flex items-center justify-between">
          <Typography variant="h6" fontWeight={700}>My Syllabi</Typography>
          <Button startIcon={<Clock size={16} />} onClick={() => onNavigate('notifications')}>Alerts{unreadCount ? ` (${unreadCount})` : ''}</Button>
        </div>

        {loading ? (
          <div className="flex justify-center p-12"><CircularProgress /></div>
        ) : documents.length === 0 ? (
          <Card variant="outlined"><CardContent className="py-12 text-center"><FileText className="mx-auto mb-3 text-slate-400" /><Typography>No documents yet.</Typography></CardContent></Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {documents.map((document) => (
              <Card key={document.id} variant="outlined">
                <CardContent>
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <Typography fontWeight={700}>{document.content?.course?.code || document.title}</Typography>
                    <Chip size="small" label={document.status.replace('_', ' ')} color={statusColor(document.status)} />
                  </div>
                  <Typography variant="body2">{document.title}</Typography>
                  {document.description && <Typography variant="body2" color="text.secondary" mt={1}>{document.description}</Typography>}
                  <Typography variant="caption" color="text.secondary" display="block" mt={1}>
                    Updated {new Date(document.updated_at).toLocaleString()}
                    {document.content?.course?.term ? ` · ${document.content.course.term}` : ''}
                    {document.content?.course?.section ? ` · Section ${document.content.course.section}` : ''}
                  </Typography>
                </CardContent>
                <CardActions><Button size="small" onClick={() => onNavigate(`open-syllabus:${document.id}`)}>Open workspace</Button></CardActions>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
