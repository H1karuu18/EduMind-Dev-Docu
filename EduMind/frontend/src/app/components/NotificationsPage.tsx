import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Chip, CircularProgress, Paper, Typography } from '@mui/material';
import { getSupabaseClient, hasSupabaseConfig } from '../supabase';

interface NotificationRow {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  created_at: string;
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [deadlinesOnly, setDeadlinesOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNotifications = useCallback(async () => {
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
      setError(authError?.message ?? 'Sign in to view notifications.');
      setLoading(false);
      return;
    }
    const { data, error: queryError } = await client.from('notifications')
      .select('id,type,title,message,read,created_at')
      .eq('user_id', auth.user.id)
      .order('created_at', { ascending: false });
    if (queryError) setError(queryError.message);
    else setNotifications((data as NotificationRow[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { void loadNotifications(); }, [loadNotifications]);

  const markAllAsRead = async () => {
    const client = getSupabaseClient();
    const unread = notifications.filter((notification) => !notification.read);
    if (!unread.length) return;
    const { error: updateError } = await client.from('notifications')
      .update({ read: true })
      .in('id', unread.map((notification) => notification.id));
    if (updateError) setError(updateError.message);
    else setNotifications((current) => current.map((notification) => ({ ...notification, read: true })));
  };

  const filtered = deadlinesOnly
    ? notifications.filter((notification) => notification.type.toLowerCase().includes('deadline'))
    : notifications;

  return (
    <div className="h-full overflow-y-auto bg-[#F8F9FA]">
      <div className="border-b bg-white px-8 py-4">
        <Typography variant="h5" fontWeight={700}>Notifications</Typography>
      </div>
      <div className="mx-auto max-w-4xl p-6">
        {error && <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => void loadNotifications()}>Retry</Button>}>{error}</Alert>}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Button variant={deadlinesOnly ? 'contained' : 'outlined'} onClick={() => setDeadlinesOnly((value) => !value)}>Deadlines</Button>
          <Button onClick={() => void markAllAsRead()} disabled={!notifications.some((item) => !item.read)}>Mark all as read</Button>
        </div>
        {loading ? <div className="flex justify-center p-12"><CircularProgress /></div>
          : filtered.length === 0 ? <Paper className="p-10 text-center"><Typography>You have no alerts.</Typography></Paper>
            : <div className="space-y-3">
              {filtered.map((notification) => (
                <Paper key={notification.id} sx={{ p: 2, borderLeft: notification.read ? undefined : '4px solid #2B6CB0' }}>
                  <div className="flex items-start justify-between gap-2">
                    <Typography fontWeight={700}>{notification.title}</Typography>
                    <Chip size="small" label={notification.read ? 'Read' : 'Unread'} color={notification.read ? 'default' : 'primary'} />
                  </div>
                  <Typography variant="body2" mt={1}>{notification.message}</Typography>
                  <Typography variant="caption" color="text.secondary">{new Date(notification.created_at).toLocaleString()}</Typography>
                </Paper>
              ))}
            </div>}
      </div>
    </div>
  );
}
