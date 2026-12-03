import { useCallback, useEffect, useState } from 'react';
import { Alert, Chip, CircularProgress, Paper, Tab, Tabs, Typography } from '@mui/material';
import { ArrowRight, FileText } from 'lucide-react';
import { getSupabaseClient, hasSupabaseConfig } from '../supabase';

interface SharedDocument {
  id: string;
  title: string;
  owner_id: string;
  status: string;
  updated_at: string;
  content: { course?: { code?: string; term?: string } } | null;
}

interface CollaboratorGrant {
  id: string;
  document_id: string;
  role?: string;
  permission?: string;
  status?: string;
  document?: SharedDocument;
}

export default function CollaborationsPage() {
  const [tab, setTab] = useState(0);
  const [shared, setShared] = useState<SharedDocument[]>([]);
  const [grants, setGrants] = useState<CollaboratorGrant[]>([]);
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
    const { data: auth, error: authError } = await client.auth.getUser();
    if (authError || !auth.user) {
      setError(authError?.message ?? 'Sign in to view shared syllabi.');
      setLoading(false);
      return;
    }
    const [documentsResult, grantsResult] = await Promise.all([
      client.from('academic_documents').select('id,title,owner_id,status,updated_at,content').neq('owner_id', auth.user.id).order('updated_at', { ascending: false }),
      client.from('syllabus_collaborators').select('id,syllabus_id,role,status').eq('user_id', auth.user.id).eq('status', 'accepted'),
    ]);
    if (documentsResult.error) setError(documentsResult.error.message);
    else setShared((documentsResult.data as SharedDocument[]) ?? []);
    if (grantsResult.error) {
      if (!error) setError(grantsResult.error.message);
    } else {
      setGrants((grantsResult.data ?? []).map((grant) => ({
        id: grant.id,
        document_id: grant.syllabus_id,
        role: grant.role,
        status: grant.status,
      })));
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const documents = tab === 0 ? shared : grants.map((grant) => ({
    id: grant.document_id,
    title: shared.find((document) => document.id === grant.document_id)?.title ?? grant.document_id,
    owner_id: '',
    status: grant.role ?? 'viewer',
    updated_at: '',
    content: null,
  }));

  return (
    <div className="h-full overflow-y-auto bg-[#F8F9FA]">
      <div className="border-b border-[#E2E8F0] bg-white px-8 py-4">
        <div className="mb-1 flex items-center gap-1.5 text-xs text-[#718096]"><span>Dashboard</span><ArrowRight size={12} /><span>Shared With Me</span></div>
        <Typography variant="h5" fontWeight={700}>Shared With Me</Typography>
      </div>
      <div className="mx-auto max-w-5xl px-6 py-6">
        {error && <Alert severity="error" sx={{ mb: 3 }} action={<button onClick={() => void load()}>Retry</button>}>{error}</Alert>}
        <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ mb: 3 }}>
          <Tab label="Shared syllabi" />
          <Tab label="Collaborator access" />
        </Tabs>
        {loading ? <div className="flex justify-center p-12"><CircularProgress /></div>
          : documents.length === 0 ? <Paper className="p-12 text-center"><FileText className="mx-auto mb-3 text-slate-400" /><Typography>No shared syllabi are available yet.</Typography></Paper>
            : <div className="space-y-3">
              {documents.map((document) => (
                <Paper key={document.id} sx={{ p: 3 }}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Typography fontWeight={700}>{document.content?.course?.code || document.title}</Typography>
                      <Typography variant="body2">{document.title}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {document.content?.course?.term ? `${document.content.course.term} · ` : ''}
                        {document.updated_at ? `Updated ${new Date(document.updated_at).toLocaleDateString()}` : ''}
                      </Typography>
                    </div>
                    <Chip size="small" label={document.status} />
                  </div>
                </Paper>
              ))}
            </div>}
      </div>
    </div>
  );
}
