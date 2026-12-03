-- Provision EduMind application profiles for official QA/UAT demo Auth users.
--
-- Before running:
--   1. Create these users under Supabase Dashboard > Authentication > Users.
--   2. Set a password for each user there and confirm the email.
--   3. Replace these demo addresses if you use different Auth user emails.
--
-- This script deliberately does not insert into auth.users or set passwords.
-- Supabase Auth owns user creation, password hashing, and email confirmation.

begin;

insert into public.institutions(name)
values ('Asia Pacific College')
on conflict (lower(name)) do nothing;

do $$
declare
  missing_emails text;
begin
  select string_agg(expected.email, ', ' order by expected.email)
    into missing_emails
  from (
    values
      ('pro@edumind.com'),
      ('free@edumind.com'),
      ('faculty@apc.edu.ph'),
      ('ed@apc.edu.ph'),
      ('admin@apc.edu.ph'),
      ('system-admin@edumind.com')
  ) as expected(email)
  where not exists (
    select 1
    from auth.users u
    where lower(u.email) = expected.email
  );

  if missing_emails is not null then
    raise exception
      'Create and confirm these Auth users before running this script: %',
      missing_emails;
  end if;
end;
$$;

insert into public.profiles (id, auth_user_id, full_name, email, role, teaches_subject, institution_id)
select
  u.id,
  u.id,
  account.full_name,
  u.email,
  account.role::public.edumind_role,
  account.teaches_subject,
  institution.id
from auth.users u
join (
  values
    ('pro@edumind.com', 'Primary Demo Educator', 'Educator', false),
    ('free@edumind.com', 'Invited Co-author Demo Educator', 'Educator', false),
    ('faculty@apc.edu.ph', 'Faculty Reviewer', 'Reviewer', true),
    ('ed@apc.edu.ph', 'Executive Director Reviewer', 'Reviewer', false),
    ('admin@apc.edu.ph', 'Institutional Admin', 'Admin', false),
    ('system-admin@edumind.com', 'System Admin', 'System Admin', false)
) as account(email, full_name, role, teaches_subject)
  on lower(u.email) = account.email
cross join lateral (
  select id from public.institutions
  where lower(name)=lower('Asia Pacific College')
  limit 1
) institution
on conflict (auth_user_id) do update
set
  full_name = excluded.full_name,
  email = excluded.email,
  role = excluded.role,
  teaches_subject = excluded.teaches_subject,
  institution_id = excluded.institution_id;

commit;
