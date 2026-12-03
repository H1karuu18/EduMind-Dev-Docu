import { useEffect, useState } from 'react';
import {
  Alert, Button, Chip, MenuItem, Paper, Select, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Download, RefreshCw } from 'lucide-react';
import { getSupabaseClient, hasSupabaseConfig } from '../supabase';

interface Account {
  id: string;
  auth_user_id: string;
  full_name: string;
  email: string;
  role: 'Educator' | 'Reviewer' | 'Admin';
  archived: boolean;
}
interface HealthResponse {
  checked_at: string;
  services: Record<string, { status: 'healthy' | 'degraded' | 'unavailable'; detail: string }>;
  recent_audit_entry_count: number;
}

export default function AdminPanel({ currentPage = 'dashboard' }: { currentPage?: string }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [auditRows, setAuditRows] = useState<any[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    if (!hasSupabaseConfig()) return;
    const client = getSupabaseClient();
    void client.auth.getUser().then(async ({ data: authData }) => {
      if (!authData.user) return;
      const { data: profile } = await client.from('profiles').select('institution_id').eq('auth_user_id', authData.user.id).single();
      if (!profile?.institution_id) return;
      const { data } = await client
        .from('profiles')
        .select('id,auth_user_id,full_name,email,role,archived')
        .eq('institution_id', profile.institution_id)
        .order('full_name');
      setAccounts((data as Account[]) ?? []);
      const { data: audits } = await client
        .from('audit_entries')
        .select('*')
        .eq('institution_id', profile.institution_id)
        .order('created_at', { ascending: false })
        .limit(100);
      setAuditRows(audits ?? []);
    });
  }, [currentPage]);

  const changeRole = async (account: Account, role: Account['role']) => {
    if (account.auth_user_id === (await getSupabaseClient().auth.getUser()).data.user?.id) {
      setMessage('You cannot remove or change your own admin role.');
      return;
    }
    const { error } = await getSupabaseClient().rpc('set_profile_role', {
      target_user_id: account.auth_user_id,
      new_role: role,
    });
    if (error) setMessage(error.message);
    else {
      setAccounts((rows) => rows.map((row) => row.id === account.id ? { ...row, role } : row));
      setMessage('Role updated.');
    }
  };

  const archive = async (account: Account) => {
    const client = getSupabaseClient();
    const { data: authData } = await client.auth.getUser();
    if (account.auth_user_id === authData.user?.id) {
      setMessage('You cannot archive your own account.');
      return;
    }
    const { error } = await client.rpc('set_profile_archived', {
      target_user_id: account.auth_user_id,
      archived_state: !account.archived,
    });
    if (error) setMessage(error.message);
    else {
      setAccounts((rows) => rows.map((row) => row.id === account.id ? { ...row, archived: !account.archived } : row));
      setMessage(account.archived ? 'Account un-archived.' : 'Account archived.');
    }
  };

  const title =
    currentPage === 'merges-retractions' ? 'Merges & Retractions'
      : currentPage === 'system-health' ? 'System Health'
        : currentPage === 'audit-logs' ? 'Audit Logs'
          : 'Manage Accounts & Roles';

  const refreshHealth = async () => {
    try {
      const { data: sessionData, error: sessionError } = await getSupabaseClient().auth.getSession();
      if (sessionError) throw sessionError;
      const token = sessionData.session?.access_token;
      if (!token) throw new Error('Sign in before checking system health.');
      const response = await fetch('/api/system-health', { headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'System health check failed.');
      setHealth(result as HealthResponse);
    } catch (healthError) {
      setMessage(healthError instanceof Error ? healthError.message : 'System health check failed.');
    }
  };

  useEffect(() => {
    if (currentPage === 'system-health') void refreshHealth();
  }, [currentPage]);

  const exportAudit = () => {
    const csv = [
      ['timestamp', 'actor', 'action', 'target', 'details'],
      ...auditRows.map((row) => [row.created_at, row.actor_id ?? '', row.action, row.target ?? '', JSON.stringify(row.details ?? {})]),
    ].map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'edumind-audit-log.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-8 py-4">
        <Typography variant="h5" sx={{ fontWeight: 700 }}>{title}</Typography>
      </div>
      <div className="max-w-7xl mx-auto px-8 py-6">
        {message && <Alert severity="info" sx={{ mb: 3 }}>{message}</Alert>}

        {(currentPage === 'dashboard' || currentPage === 'manage-accounts') && (
          <>
            <TextField size="small" label="Search users" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ mb: 2, width: 320 }} />
            <TableContainer component={Paper}>
              <Table>
                <TableHead><TableRow><TableCell>Name</TableCell><TableCell>Email</TableCell><TableCell>Role</TableCell><TableCell>Status</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
                <TableBody>
                  {accounts.filter((a) => `${a.full_name} ${a.email} ${a.role}`.toLowerCase().includes(search.toLowerCase())).map((account) => (
                    <TableRow key={account.id}>
                      <TableCell>{account.full_name}</TableCell>
                      <TableCell>{account.email}</TableCell>
                      <TableCell>
                        <Select size="small" value={account.role} onChange={(e) => void changeRole(account, e.target.value as Account['role'])}>
                          <MenuItem value="Educator">Educator</MenuItem>
                          <MenuItem value="Reviewer">Reviewer</MenuItem>
                          <MenuItem value="Admin">Admin</MenuItem>
                        </Select>
                      </TableCell>
                      <TableCell><Chip size="small" label={account.archived ? 'Archived' : 'Active'} color={account.archived ? 'default' : 'success'} /></TableCell>
                      <TableCell align="right"><Button size="small" onClick={() => void archive(account)}>{account.archived ? 'Un-archive' : 'Archive'}</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}

        {currentPage === 'merges-retractions' && (
          <Paper sx={{ p: 3 }}>
            <Typography fontWeight={700} mb={1}>Merged updates</Typography>
            <Alert severity="info">Retraction actions require the server workflow to create a restoring revision and audit entry.</Alert>
          </Paper>
        )}

        {currentPage === 'system-health' && (
          <Paper sx={{ p: 3 }}>
            <div className="flex justify-between items-center mb-4">
              <Typography fontWeight={700}>Service status</Typography>
              <Button startIcon={<RefreshCw />} onClick={() => void refreshHealth()}>Refresh</Button>
            </div>
            {Object.entries(health?.services ?? {}).map(([service, check]) => (
              <div key={service} className="flex justify-between border-b py-3">
                <span>{service}: {check.detail}</span>
                <Chip size="small" label={check.status} color={check.status === 'healthy' ? 'success' : check.status === 'degraded' ? 'warning' : 'error'} />
              </div>
            ))}
            {!health && <Typography variant="body2" color="text.secondary">Service checks have not completed.</Typography>}
            {health && <Typography variant="caption" mt={2} display="block">Last checked: {new Date(health.checked_at).toLocaleString()}</Typography>}
          </Paper>
        )}

        {currentPage === 'audit-logs' && (
          <Paper sx={{ p: 3 }}>
            <div className="flex justify-between mb-3"><Typography fontWeight={700}>Append-only audit entries</Typography><Button startIcon={<Download />} onClick={exportAudit}>Export CSV</Button></div>
            <TableContainer><Table size="small"><TableHead><TableRow><TableCell>Timestamp</TableCell><TableCell>Action</TableCell><TableCell>Target</TableCell></TableRow></TableHead>
              <TableBody>{auditRows.map((row) => <TableRow key={row.id}><TableCell>{row.created_at}</TableCell><TableCell>{row.action}</TableCell><TableCell>{row.target}</TableCell></TableRow>)}</TableBody>
            </Table>
            </TableContainer>
          </Paper>
        )}
      </div>
    </div>
  );
}
