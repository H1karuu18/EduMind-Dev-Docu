import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Chip, CircularProgress, FormControl, InputAdornment, InputLabel,
  MenuItem, Paper, Select, TextField, Typography,
} from '@mui/material';
import { Download, Eye, FileText, Search, Upload } from 'lucide-react';
import { getSupabaseClient, hasSupabaseConfig } from '../supabase';

interface Resource {
  id: string;
  title: string;
  resource_type: string;
  description: string | null;
  subject: string | null;
  term: string | null;
  owner_id: string | null;
  storage_path: string | null;
  attached_syllabus_id: string | null;
  created_at: string;
}
interface SyllabusOption { id: string; title: string; }

const STORAGE_BUCKET = 'resources';
const ALLOWED_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export default function ActivityBank() {
  const [resources, setResources] = useState<Resource[]>([]);
  const [syllabi, setSyllabi] = useState<SyllabusOption[]>([]);
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [termFilter, setTermFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const loadResources = useCallback(async () => {
    if (!hasSupabaseConfig()) {
      setError('Supabase is not configured for this deployment.');
      setResources([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const client = getSupabaseClient();
    const [resourcesResult, syllabiResult] = await Promise.all([
      client.from('resources')
        .select('id,title,resource_type,description,subject,term,owner_id,storage_path,attached_syllabus_id,created_at')
        .order('created_at', { ascending: false }),
      client.from('academic_documents').select('id,title').order('updated_at', { ascending: false }),
    ]);
    if (resourcesResult.error) setError(resourcesResult.error.message);
    else setResources((resourcesResult.data as Resource[]) ?? []);
    if (syllabiResult.error) setError((current) => current || syllabiResult.error.message);
    else setSyllabi((syllabiResult.data as SyllabusOption[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { void loadResources(); }, [loadResources]);

  const subjects = useMemo(() =>
    [...new Set(resources.map((item) => item.subject).filter((value): value is string => Boolean(value)))].sort(),
  [resources]);
  const types = useMemo(() =>
    [...new Set(resources.map((item) => item.resource_type).filter(Boolean))].sort(),
  [resources]);
  const terms = useMemo(() =>
    [...new Set(resources.map((item) => item.term).filter((value): value is string => Boolean(value)))].sort(),
  [resources]);

  const filtered = resources.filter((resource) => {
    const searchMatches = `${resource.title} ${resource.description ?? ''} ${resource.subject ?? ''} ${resource.resource_type}`
      .toLowerCase().includes(search.toLowerCase());
    return searchMatches
      && (subjectFilter === 'all' || resource.subject === subjectFilter)
      && (typeFilter === 'all' || resource.resource_type === typeFilter)
      && (termFilter === 'all' || resource.term === termFilter);
  });

  const upload = async (file?: File) => {
    if (!file) return;
    setError('');
    if (!ALLOWED_TYPES.has(file.type)) {
      setError('Only PDF, DOCX, and PPTX files can be uploaded.');
      return;
    }
    const { data: authData, error: authError } = await getSupabaseClient().auth.getUser();
    if (authError || !authData.user) {
      setError(authError?.message ?? 'Sign in to upload a resource.');
      return;
    }
    setUploading(true);
    const path = `${authData.user.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const client = getSupabaseClient();
    const { data: profile, error: profileError } = await client.from('profiles')
      .select('institution_id')
      .eq('auth_user_id', authData.user.id)
      .single();
    if (profileError) {
      setError(profileError.message);
      setUploading(false);
      return;
    }
    const { error: storageError } = await client.storage.from(STORAGE_BUCKET).upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    if (storageError) {
      setError(storageError.message);
      setUploading(false);
      return;
    }
    const title = file.name.replace(/\.[^.]+$/, '');
    const resourceType = file.type.includes('presentation') ? 'PPT' : file.type === 'application/pdf' ? 'Reference' : 'Document';
    const { error: insertError } = await client.from('resources').insert({
      owner_id: authData.user.id,
      title,
      resource_type: resourceType,
      subject: null,
      term: null,
      institution_id: profile.institution_id,
      description: '',
      storage_path: path,
      metadata: { mime_type: file.type, original_name: file.name },
    });
    if (insertError) {
      await client.storage.from(STORAGE_BUCKET).remove([path]);
      setError(insertError.message);
    } else {
      await loadResources();
    }
    setUploading(false);
  };

  const openResource = async (resource: Resource, download: boolean) => {
    if (!resource.storage_path) {
      setError('This resource has no file attached.');
      return;
    }
    const { data, error: signedUrlError } = await getSupabaseClient()
      .storage.from(STORAGE_BUCKET)
      .createSignedUrl(resource.storage_path, 60, download ? { download: true } : undefined);
    if (signedUrlError) {
      setError(signedUrlError.message);
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  const attachToSyllabus = async (resource: Resource, syllabusId: string) => {
    const { error: updateError } = await getSupabaseClient().from('resources')
      .update({ attached_syllabus_id: syllabusId || null })
      .eq('id', resource.id);
    if (updateError) setError(updateError.message);
    else setResources((current) => current.map((item) =>
      item.id === resource.id ? { ...item, attached_syllabus_id: syllabusId || null } : item));
  };

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-8 py-4">
        <div className="flex items-center justify-between">
          <div>
            <Typography variant="h5" sx={{ fontWeight: 700 }}>Resource Bank</Typography>
            <Typography variant="body2" color="text.secondary">Shared course materials from Supabase Storage</Typography>
          </div>
          <Button component="label" variant="contained" startIcon={uploading ? <CircularProgress size={16} /> : <Upload size={16} />} disabled={uploading}>
            Upload resource
            <input hidden type="file" accept=".pdf,.docx,.pptx" onChange={(event) => {
              void upload(event.target.files?.[0]);
              event.target.value = '';
            }} />
          </Button>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-6 py-6">
        {error && <Alert severity="error" sx={{ mb: 3 }} action={<Button color="inherit" size="small" onClick={() => void loadResources()}>Retry</Button>}>{error}</Alert>}
        <Paper sx={{ p: 3, mb: 3 }}>
          <TextField
            fullWidth
            label="Search resources"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            InputProps={{ startAdornment: <InputAdornment position="start"><Search size={18} /></InputAdornment> }}
            sx={{ mb: 2 }}
          />
          <div className="flex flex-wrap gap-3">
            <FormControl size="small" sx={{ minWidth: 160 }}>
              <InputLabel>Subject</InputLabel>
              <Select value={subjectFilter} label="Subject" onChange={(event) => setSubjectFilter(event.target.value)}>
                <MenuItem value="all">All subjects</MenuItem>
                {subjects.map((subject) => <MenuItem key={subject} value={subject}>{subject}</MenuItem>)}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 160 }}>
              <InputLabel>Type</InputLabel>
              <Select value={typeFilter} label="Type" onChange={(event) => setTypeFilter(event.target.value)}>
                <MenuItem value="all">All types</MenuItem>
                {types.map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 160 }}>
              <InputLabel>Term</InputLabel>
              <Select value={termFilter} label="Term" onChange={(event) => setTermFilter(event.target.value)}>
                <MenuItem value="all">All terms</MenuItem>
                {terms.map((term) => <MenuItem key={term} value={term}>{term}</MenuItem>)}
              </Select>
            </FormControl>
            <Button onClick={() => { setSearch(''); setSubjectFilter('all'); setTypeFilter('all'); setTermFilter('all'); }}>Clear filters</Button>
          </div>
        </Paper>

        {loading ? (
          <div className="flex justify-center p-12"><CircularProgress /></div>
        ) : filtered.length === 0 ? (
          <Paper className="p-12 text-center">
            <FileText className="mx-auto mb-3 text-slate-400" />
            <Typography color="text.secondary">{resources.length ? 'No resources match these filters.' : 'No shared materials are available yet.'}</Typography>
          </Paper>
        ) : (
          <>
            <Typography variant="body2" color="text.secondary" mb={2}>Showing {filtered.length} of {resources.length} resources</Typography>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((resource) => (
                <Paper key={resource.id} sx={{ p: 3 }}>
                  <div className="mb-3 flex items-start gap-3">
                    <FileText className="mt-1 shrink-0 text-slate-500" />
                    <div className="min-w-0">
                      <Typography fontWeight={700} className="break-words">{resource.title}</Typography>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {resource.subject && <Chip size="small" label={resource.subject} />}
                        <Chip size="small" label={resource.resource_type} />
                        {resource.term && <Chip size="small" variant="outlined" label={resource.term} />}
                      </div>
                    </div>
                  </div>
                  {resource.description && <Typography variant="body2" color="text.secondary" mb={2}>{resource.description}</Typography>}
                  <Typography variant="caption" color="text.secondary" display="block" mb={2}>
                    Added {new Date(resource.created_at).toLocaleDateString()}
                  </Typography>
                  <div className="flex gap-2">
                    <Button size="small" startIcon={<Eye size={14} />} onClick={() => void openResource(resource, false)}>Preview</Button>
                    <Button size="small" startIcon={<Download size={14} />} onClick={() => void openResource(resource, true)}>Download</Button>
                  </div>
                  {resource.owner_id && syllabi.length > 0 && (
                    <FormControl size="small" fullWidth sx={{ mt: 2 }}>
                      <InputLabel>Attach to syllabus</InputLabel>
                      <Select
                        label="Attach to syllabus"
                        value={resource.attached_syllabus_id ?? ''}
                        onChange={(event) => void attachToSyllabus(resource, event.target.value)}
                      >
                        <MenuItem value="">Not attached</MenuItem>
                        {syllabi.map((syllabus) => <MenuItem key={syllabus.id} value={syllabus.id}>{syllabus.title}</MenuItem>)}
                      </Select>
                    </FormControl>
                  )}
                </Paper>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
