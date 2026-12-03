import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Typography,
} from '@mui/material';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getSupabaseClient } from '../supabase';

interface DocumentRow {
  id: string;
  document_type: string;
  status: string;
  created_at: string;
}

interface SubmissionRow {
  document_id: string;
  submitted_by: string;
  status: string;
  submitted_at: string;
  due_at: string | null;
}

interface ApprovalRow {
  reviewer_id: string;
  decision: string | null;
  created_at: string;
  decided_at: string | null;
}

interface ProfileRow {
  auth_user_id: string;
  full_name: string;
  role: string;
}

interface ResourceRow {
  resource_type: string;
  created_at: string;
}

interface ActivityRow {
  actor_id: string | null;
  created_at: string;
}

interface AnalyticsData {
  documents: DocumentRow[];
  submissions: SubmissionRow[];
  approvals: ApprovalRow[];
  profiles: ProfileRow[];
  resources: ResourceRow[];
  sessions: { created_at: string }[];
  activity: ActivityRow[];
}

const EMPTY_DATA: AnalyticsData = {
  documents: [],
  submissions: [],
  approvals: [],
  profiles: [],
  resources: [],
  sessions: [],
  activity: [],
};

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  in_review: 'In Review',
  approved: 'Approved',
};

const dateInRange = (value: string | null | undefined, from: string, to: string, year: string) => {
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const day = value.slice(0, 10);
  return (!from || day >= from) && (!to || day <= to) &&
    (year === 'all' || String(date.getFullYear()) === year);
};

const displayDate = (value?: string) =>
  value ? new Date(value).toLocaleDateString() : '—';

export default function AdminAnalytics() {
  const [data, setData] = useState<AnalyticsData>(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [year, setYear] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'submissions' | 'activity'>('submissions');
  const [sortAscending, setSortAscending] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const client = getSupabaseClient();
        const results = await Promise.all([
          client.from('academic_documents').select('id, document_type, status, created_at'),
          client.from('submission_records').select('document_id, submitted_by, status, submitted_at, due_at'),
          client.from('approval_records').select('reviewer_id, decision, created_at, decided_at'),
          client.from('profiles').select('auth_user_id, full_name, role'),
          client.from('resources').select('resource_type, created_at'),
          client.from('ai_sessions').select('created_at'),
          client.from('audit_logs').select('actor_id, created_at'),
        ]);
        const failed = results.find((result) => result.error);
        if (failed?.error) throw failed.error;
        if (!active) return;
        setData({
          documents: (results[0].data ?? []) as DocumentRow[],
          submissions: (results[1].data ?? []) as SubmissionRow[],
          approvals: (results[2].data ?? []) as ApprovalRow[],
          profiles: (results[3].data ?? []) as ProfileRow[],
          resources: (results[4].data ?? []) as ResourceRow[],
          sessions: (results[5].data ?? []) as { created_at: string }[],
          activity: (results[6].data ?? []) as ActivityRow[],
        });
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Analytics data could not be loaded.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const availableYears = useMemo(() => {
    const years = new Set(
      [...data.documents.map((row) => row.created_at), ...data.submissions.map((row) => row.submitted_at)]
        .map((date) => String(new Date(date).getFullYear()))
        .filter((value) => value !== 'NaN'),
    );
    return [...years].sort((a, b) => Number(b) - Number(a));
  }, [data.documents, data.submissions]);

  const filtered = useMemo(() => ({
    documents: data.documents.filter((row) =>
      row.document_type.toLowerCase() === 'syllabus' && dateInRange(row.created_at, from, to, year)),
    submissions: data.submissions.filter((row) => dateInRange(row.submitted_at, from, to, year)),
    approvals: data.approvals.filter((row) =>
      dateInRange(row.decided_at ?? row.created_at, from, to, year)),
    resources: data.resources.filter((row) => dateInRange(row.created_at, from, to, year)),
    sessions: data.sessions.filter((row) => dateInRange(row.created_at, from, to, year)),
    activity: data.activity.filter((row) => dateInRange(row.created_at, from, to, year)),
  }), [data, from, to, year]);

  const documentIds = useMemo(
    () => new Set(data.documents
      .filter((row) => row.document_type.toLowerCase() === 'syllabus')
      .map((row) => row.id)),
    [data.documents],
  );
  const syllabusSubmissions = filtered.submissions.filter((row) => documentIds.has(row.document_id));
  const statusData = ['draft', 'submitted', 'in_review', 'approved'].map((status) => ({
    status: STATUS_LABELS[status],
    count: filtered.documents.filter((row) => row.status.toLowerCase() === status).length,
  }));
  const submissionMonths = useMemo(() => {
    const counts = new Map<string, number>();
    for (const submission of syllabusSubmissions) {
      const date = new Date(submission.submitted_at);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => ({
      month,
      submissions: count,
    }));
  }, [syllabusSubmissions]);
  const pendingApprovals = filtered.approvals.filter((row) => !row.decision);
  const completedApprovals = filtered.approvals.length - pendingApprovals.length;
  const reviewerNames = new Map(data.profiles.map((profile) => [profile.auth_user_id, profile.full_name]));
  const pendingByReviewer = [...pendingApprovals.reduce((counts, row) => {
    counts.set(row.reviewer_id, (counts.get(row.reviewer_id) ?? 0) + 1);
    return counts;
  }, new Map<string, number>())]
    .map(([id, count]) => ({ name: reviewerNames.get(id) ?? 'Reviewer', count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const approvedCount = filtered.documents.filter((row) => row.status.toLowerCase() === 'approved').length;
  const reviewDays = filtered.approvals
    .filter((row) => row.decided_at)
    .map((row) => (new Date(row.decided_at!).getTime() - new Date(row.created_at).getTime()) / 86_400_000)
    .filter((days) => Number.isFinite(days) && days >= 0);
  const averageReviewDays = reviewDays.length
    ? (reviewDays.reduce((sum, days) => sum + days, 0) / reviewDays.length).toFixed(1)
    : '—';
  const overdueCount = syllabusSubmissions.filter((row) =>
    row.due_at && new Date(row.due_at).getTime() < Date.now() &&
    !['approved', 'returned'].includes(row.status.toLowerCase()),
  ).length;
  const lastActivity = new Map<string, string>();
  for (const event of filtered.activity) {
    if (event.actor_id && (!lastActivity.has(event.actor_id) ||
      new Date(event.created_at) > new Date(lastActivity.get(event.actor_id)!))) {
      lastActivity.set(event.actor_id, event.created_at);
    }
  }
  const facultyRows = data.profiles
    .filter((profile) => profile.role === 'Educator')
    .map((profile) => ({
      name: profile.full_name,
      submissions: syllabusSubmissions.filter((row) => row.submitted_by === profile.auth_user_id).length,
      activity: lastActivity.get(profile.auth_user_id),
    }))
    .sort((a, b) => {
      const comparison = sortBy === 'name'
        ? a.name.localeCompare(b.name)
        : sortBy === 'activity'
          ? (a.activity ?? '').localeCompare(b.activity ?? '')
          : a.submissions - b.submissions;
      return sortAscending ? comparison : -comparison;
    });
  const resourceCounts = [
    { name: 'Lesson Plans', count: filtered.resources.filter((row) => row.resource_type.toLowerCase().includes('lesson')).length },
    { name: 'Activity Bank', count: filtered.resources.filter((row) => row.resource_type.toLowerCase().includes('activity')).length },
    { name: 'PPT Bank', count: filtered.resources.filter((row) => /ppt|presentation|slides/.test(row.resource_type.toLowerCase())).length },
    { name: 'AI Knowledge Sessions', count: filtered.sessions.length },
  ];
  const hasPeriodData = filtered.documents.length > 0 || filtered.submissions.length > 0 ||
    filtered.approvals.length > 0 || filtered.resources.length > 0 ||
    filtered.sessions.length > 0 || filtered.activity.length > 0;
  const toggleSort = (column: typeof sortBy) => {
    if (sortBy === column) setSortAscending((current) => !current);
    else {
      setSortBy(column);
      setSortAscending(true);
    }
  };
  const resetFilters = () => {
    setYear('all');
    setFrom('');
    setTo('');
  };

  return (
    <div className="min-h-full bg-[#F8F9FA] px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div>
          <Typography variant="h5" sx={{ fontWeight: 700, color: '#1E3A5F' }}>Admin Analytics</Typography>
          <Typography variant="body2" sx={{ color: '#4A5568', mt: 0.5 }}>
            Read-only overview of syllabus, reviews, faculty, and resource activity.
          </Typography>
        </div>

        <Paper sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: 2, borderRadius: '8px', p: 2.5 }}>
          <FormControl size="small" sx={{ minWidth: 180 }}>
            <InputLabel id="analytics-year-label">Academic year</InputLabel>
            <Select
              labelId="analytics-year-label"
              value={year}
              label="Academic year"
              onChange={(event) => setYear(event.target.value)}
            >
              <MenuItem value="all">All years</MenuItem>
              {availableYears.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
            </Select>
          </FormControl>
          <label className="flex flex-col gap-1 text-sm font-medium text-[#4A5568]">
            From
            <input className="h-10 rounded border border-[#CBD5E0] bg-white px-2 text-[#1A202C] focus-visible:outline-2 focus-visible:outline-[#2B6CB0]" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-[#4A5568]">
            To
            <input className="h-10 rounded border border-[#CBD5E0] bg-white px-2 text-[#1A202C] focus-visible:outline-2 focus-visible:outline-[#2B6CB0]" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
          <Button
            variant="outlined"
            onClick={resetFilters}
            sx={{ minHeight: 40, borderColor: '#1E3A5F', color: '#1E3A5F', textTransform: 'none', '&:hover': { bgcolor: '#EBF4FF' }, '&.Mui-focusVisible': { outline: '2px solid #2B6CB0' } }}
          >
            Reset
          </Button>
          <Typography variant="caption" sx={{ flexBasis: '100%', color: '#718096' }}>
            Term and department filters are unavailable; academic year is inferred from record dates.
          </Typography>
        </Paper>

        {error && <Alert severity="error">Unable to load analytics data: {error}</Alert>}
        {!loading && !error && !hasPeriodData && (
          <Alert severity="info">No data for this period</Alert>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Total syllabi', value: filtered.documents.length },
            { label: 'Approval rate', value: filtered.documents.length ? `${Math.round(approvedCount / filtered.documents.length * 100)}%` : '—' },
            { label: 'Average review time (days)', value: averageReviewDays },
            { label: 'Overdue submissions', value: overdueCount },
          ].map((card) => (
            <Paper key={card.label} sx={{ borderRadius: '8px', p: 3 }}>
              {loading ? <Skeleton width="55%" height={42} /> : (
                <Typography variant="h4" sx={{ fontWeight: 700, color: '#1E3A5F' }}>{card.value}</Typography>
              )}
              <Typography variant="body2" sx={{ color: '#4A5568', mt: 0.5 }}>{card.label}</Typography>
            </Paper>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Paper sx={{ borderRadius: '8px', p: 3 }}>
            <Typography variant="h6" sx={{ fontWeight: 600, color: '#1E3A5F', mb: 2 }}>Syllabi by status</Typography>
            {loading ? <Skeleton variant="rounded" height={260} /> : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={statusData} margin={{ bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="status" tick={{ fontSize: 12, fill: '#4A5568' }} />
                  <YAxis allowDecimals={false} label={{ value: 'Syllabi', angle: -90, position: 'insideLeft', fill: '#4A5568' }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="count" name="Syllabi" fill="#2B6CB0" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Paper>
          <Paper sx={{ borderRadius: '8px', p: 3 }}>
            <Typography variant="h6" sx={{ fontWeight: 600, color: '#1E3A5F', mb: 2 }}>Submissions over time (monthly)</Typography>
            {loading ? <Skeleton variant="rounded" height={260} /> : (
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={submissionMonths} margin={{ bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#4A5568' }} />
                  <YAxis allowDecimals={false} label={{ value: 'Submissions', angle: -90, position: 'insideLeft', fill: '#4A5568' }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="submissions" name="Submissions" stroke="#1E3A5F" strokeWidth={2} dot={{ fill: '#2B6CB0' }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </Paper>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Paper sx={{ borderRadius: '8px', p: 3 }}>
            <Typography variant="h6" sx={{ fontWeight: 600, color: '#1E3A5F', mb: 2 }}>Peer review progress</Typography>
            {loading ? <Skeleton variant="rounded" height={180} /> : (
              <>
                <div className="flex gap-6 text-sm text-[#1A202C]" aria-label="Peer review legend">
                  <span>Pending: <strong>{pendingApprovals.length}</strong></span>
                  <span>Completed: <strong>{completedApprovals}</strong></span>
                </div>
                <Typography variant="subtitle2" sx={{ mt: 2, mb: 1, color: '#4A5568' }}>Reviewers with most pending</Typography>
                {pendingByReviewer.length
                  ? pendingByReviewer.map((reviewer) => (
                    <div key={reviewer.name} className="flex justify-between border-b border-[#E2E8F0] py-2 text-sm text-[#1A202C]">
                      <span>{reviewer.name}</span><strong>{reviewer.count}</strong>
                    </div>
                  ))
                  : <Typography variant="body2" sx={{ color: '#718096' }}>No pending reviews.</Typography>}
              </>
            )}
          </Paper>

          <Paper sx={{ borderRadius: '8px', p: 3 }}>
            <Typography variant="h6" sx={{ fontWeight: 600, color: '#1E3A5F', mb: 2 }}>Resource usage</Typography>
            {loading ? <Skeleton variant="rounded" height={180} /> : (
              <div className="grid grid-cols-2 gap-3">
                {resourceCounts.map((item) => (
                  <div key={item.name} className="rounded-lg border border-[#E2E8F0] bg-white p-3">
                    <Typography variant="h5" sx={{ fontWeight: 700, color: '#1E3A5F' }}>{item.count}</Typography>
                    <Typography variant="body2" sx={{ color: '#4A5568' }}>{item.name}</Typography>
                  </div>
                ))}
              </div>
            )}
          </Paper>
        </div>

        <Paper sx={{ borderRadius: '8px', p: 3, overflowX: 'auto' }}>
          <Typography variant="h6" sx={{ fontWeight: 600, color: '#1E3A5F', mb: 2 }}>Faculty activity</Typography>
          {loading ? <Skeleton variant="rounded" height={220} /> : (
            <>
              <Typography variant="caption" sx={{ display: 'block', mb: 1.5, color: '#718096' }}>
                Lesson plan counts are unavailable; the schema has no lesson-plan records table. Last activity reflects audit events, not sign-in timestamps.
              </Typography>
              <table className="w-full min-w-[560px] border-collapse text-left text-sm text-[#1A202C]">
                <thead>
                  <tr className="border-b border-[#CBD5E0] text-[#4A5568]">
                    {([
                      ['name', 'Faculty'],
                      ['submissions', 'Syllabi submitted'],
                      ['activity', 'Last recorded activity'],
                    ] as const).map(([key, label]) => (
                      <th key={key} className="p-2 font-semibold">
                        <button
                          type="button"
                          onClick={() => toggleSort(key)}
                          className="rounded px-1 py-1 hover:bg-[#EBF4FF] focus-visible:outline-2 focus-visible:outline-[#2B6CB0]"
                        >
                          {label} {sortBy === key ? (sortAscending ? '↑' : '↓') : ''}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {facultyRows.map((row) => (
                    <tr key={row.name} className="border-b border-[#E2E8F0] last:border-0">
                      <td className="p-2">{row.name}</td>
                      <td className="p-2">{row.submissions}</td>
                      <td className="p-2">{displayDate(row.activity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </Paper>
      </div>
    </div>
  );
}
