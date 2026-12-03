# EduMind-Dev-Docu

## Supabase, Vercel, and Gemini setup

1. Run `EduMind/backend/supabase/migrations/20261203_edumind_workflows.sql` in the Supabase SQL Editor after `schema.sql`.
2. Supabase Authentication URL Configuration:
   - Site URL: `https://edu-mind-dev-docu.vercel.app`
   - Redirect URLs: `https://edu-mind-dev-docu.vercel.app/**` and `http://localhost:5173/**`
3. Set the reset-password email template link to:
   `{{ .SiteURL }}/reset-password?token_hash={{ .TokenHash }}&type=recovery`
4. In Vercel, set `GEMINI_API_KEY`, `GEMINI_MODEL` (for example `gemini-2.0-flash`), `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY`.
5. Redeploy from GitHub. The root `vercel.json` and `EduMind/frontend/vercel.json` keep `/api/*` server functions separate from SPA routes.