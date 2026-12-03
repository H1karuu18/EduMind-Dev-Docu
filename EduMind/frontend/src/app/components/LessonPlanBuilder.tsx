import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, CircularProgress, Paper, Typography } from '@mui/material';
import { FileText } from 'lucide-react';
import { getSupabaseClient, hasSupabaseConfig } from '../supabase';
import SyllabusWorkspace from './SyllabusWorkspace';

interface DocumentOption {
  id: string;
  title: string;
  status: string;
  updated_at: string;
}

export default function LessonPlanBuilder() {
  const [documents, setDocuments] = useState<DocumentOption[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDocuments = useCallback(async () => {
    if (!hasSupabaseConfig()) {
      setError('Supabase is not configured for this deployment.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const { data, error: queryError } = await getSupabaseClient()
      .from('academic_documents')
      .select('id,title,status,updated_at')
      .order('updated_at', { ascending: false });
    if (queryError) setError(queryError.message);
    else setDocuments((data as DocumentOption[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { void loadDocuments(); }, [loadDocuments]);

  if (selectedId) return <SyllabusWorkspace syllabusId={selectedId} />;

  return (
    <div className="h-full overflow-y-auto bg-[#F8F9FA] p-6">
      <div className="mx-auto max-w-5xl">
        <Typography variant="h5" fontWeight={700} mb={3}>Lesson Plan Builder</Typography>
        {error && <Alert severity="error" sx={{ mb: 3 }} action={<Button color="inherit" size="small" onClick={() => void loadDocuments()}>Retry</Button>}>{error}</Alert>}
        {loading ? <div className="flex justify-center p-12"><CircularProgress /></div>
          : documents.length === 0 ? <Paper className="p-12 text-center"><FileText className="mx-auto mb-3 text-slate-400" /><Typography>No documents yet.</Typography></Paper>
            : <div className="space-y-3">
              {documents.map((document) => (
                <Paper key={document.id} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, p: 3 }}>
                  <div><Typography fontWeight={700}>{document.title}</Typography><Typography variant="caption" color="text.secondary">{document.status} · Updated {new Date(document.updated_at).toLocaleString()}</Typography></div>
                  <Button onClick={() => setSelectedId(document.id)}>Open builder</Button>
                </Paper>
              ))}
            </div>}
      </div>
    </div>
  );
}
