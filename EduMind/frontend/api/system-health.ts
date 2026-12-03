import type { VercelRequest, VercelResponse } from '@vercel/node';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

type Check = { status: 'healthy' | 'degraded' | 'unavailable'; detail: string };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const token = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : '';
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!token || !url || !anonKey) return res.status(401).json({ error: 'Authentication required' });

  const authClient = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) return res.status(401).json({ error: 'Invalid session' });
  const { data: profile } = await authClient
    .from('profiles')
    .select('role,institution_id')
    .eq('auth_user_id', authData.user.id)
    .maybeSingle();
  if (!profile || !['System Admin', 'Admin'].includes(profile.role)) {
    return res.status(403).json({ error: 'Administrator access required' });
  }

  const checks: Record<string, Check> = {};
  const adminClient = serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false } }) : authClient;

  try {
    const { error } = await adminClient.from('profiles').select('id', { head: true, count: 'exact' });
    checks.database = error
      ? { status: 'unavailable', detail: 'Database query failed' }
      : { status: 'healthy', detail: 'Database query succeeded' };
  } catch {
    checks.database = { status: 'unavailable', detail: 'Database query failed' };
  }
  checks.authentication = { status: 'healthy', detail: 'Current authenticated session is valid' };

  try {
    const { error } = await adminClient.storage.listBuckets();
    checks.storage = error
      ? { status: 'unavailable', detail: 'Storage API check failed' }
      : { status: 'healthy', detail: 'Storage API responded' };
  } catch {
    checks.storage = { status: 'unavailable', detail: 'Storage API check failed' };
  }

  checks.email = process.env.SUPABASE_SMTP_HOST
    ? { status: 'healthy', detail: 'SMTP configuration is present' }
    : { status: 'degraded', detail: 'SMTP configuration cannot be verified from this deployment' };

  if (!process.env.GEMINI_API_KEY) {
    checks.gemini = { status: 'unavailable', detail: 'Generation service is not configured' };
  } else {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      await ai.models.generateContent({
        model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
        contents: 'Reply with OK.',
        config: { maxOutputTokens: 2 },
      });
      checks.gemini = { status: 'healthy', detail: 'Generation service responded' };
    } catch {
      checks.gemini = { status: 'unavailable', detail: 'Generation service check failed' };
    }
  }

  let auditQuery = adminClient.from('audit_entries')
    .select('id', { head: true, count: 'exact' })
    .gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  if (profile.role === 'Admin') {
    auditQuery = auditQuery.eq('institution_id', profile.institution_id);
  }
  const { count } = await auditQuery;

  return res.status(200).json({
    checked_at: new Date().toISOString(),
    services: checks,
    recent_audit_entry_count: count ?? 0,
  });
}
