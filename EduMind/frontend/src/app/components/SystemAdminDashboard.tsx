import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Chip, CircularProgress, Paper, Typography } from '@mui/material';
import { Activity, RefreshCw } from 'lucide-react';
import { getSupabaseClient, hasSupabaseConfig } from '../supabase';

interface HealthResponse {
  checked_at: string;
  services: Record<string, { status: 'healthy' | 'degraded' | 'unavailable'; detail: string }>;
  recent_audit_entry_count: number;
}

interface AuditEntry {
  id: string;
  action: string;
  target: string | null;
  created_at: string;
}

export default function SystemAdminDashboard() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!hasSupabaseConfig()) {
      setError('Supabase is not configured for this deployment.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const client = getSupabaseClient();
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    const token = sessionData.session?.access_token;
    if (sessionError || !token) {
      setError(sessionError?.message ?? 'Sign in as System Admin to view health.');
      setLoading(false);
      return;
    }
    const [healthResponse, auditResult] = await Promise.all([
      fetch('/api/system-health', { headers: { Authorization: `Bearer ${token}` } }),
      client.from('audit_entries').select('id,action,target,created_at').order('created_at', { ascending: false }).limit(50),
    ]);
    const healthBody = await healthResponse.json();
    if (!healthResponse.ok) setError(healthBody.error ?? 'System health check failed.');
    else setHealth(healthBody as HealthResponse);
    if (auditResult.error) setError((current) => current || auditResult.error.message);
    else setAudit((auditResult.data as AuditEntry[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <div className="h-full overflow-y-auto bg-[#F8F9FA]">
      <div className="border-b bg-white px-8 py-4">
        <Typography variant="h5" fontWeight={700}>System Health Dashboard</Typography>
        <Typography variant="body2" color="text.secondary">Global service status and audit overview</Typography>
      </div>
      <div className="mx-auto max-w-7xl space-y-5 p-6">
        {error && <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void refresh()}>Retry</Button>}>{error}</Alert>}
        <Paper sx={{ p: 3 }}>
          <div className="mb-4 flex items-center justify-between">
            <Typography fontWeight={700}>Services</Typography>
            <Button startIcon={<RefreshCw size={16} />} onClick={() => void refresh()} disabled={loading}>Refresh</Button>
          </div>
          {loading && !health ? <div className="flex justify-center p-8"><CircularProgress /></div>
            : <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
              {Object.entries(health?.services ?? {}).map(([service, check]) => (
                <Paper key={service} variant="outlined" sx={{ p: 2 }}>
                  <div className="mb-2 flex items-center justify-between">
                    <Typography fontWeight={600}>{service}</Typography>
                    <Chip size="small" label={check.status} color={check.status === 'healthy' ? 'success' : check.status === 'degraded' ? 'warning' : 'error'} />
                  </div>
                  <Typography variant="body2" color="text.secondary">{check.detail}</Typography>
                </Paper>
              ))}
            </div>}
          {health && <Typography variant="caption" color="text.secondary" display="block" mt={2}>Last checked: {new Date(health.checked_at).toLocaleString()} · {health.recent_audit_entry_count} audit entries in the last 24 hours</Typography>}
        </Paper>

        <Paper sx={{ p: 3 }}>
          <Typography fontWeight={700} mb={2}><Activity className="mr-2 inline" size={16} />Global audit log</Typography>
          {audit.length === 0 && !loading ? <Typography color="text.secondary">No activity has been recorded yet.</Typography>
            : <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left"><th className="p-2">Timestamp</th><th className="p-2">Action</th><th className="p-2">Target</th></tr></thead>
                <tbody>{audit.map((entry) => <tr key={entry.id} className="border-b"><td className="p-2">{new Date(entry.created_at).toLocaleString()}</td><td className="p-2">{entry.action}</td><td className="p-2">{entry.target ?? '—'}</td></tr>)}</tbody>
              </table>
            </div>}
        </Paper>
      </div>
    </div>
  );
}
