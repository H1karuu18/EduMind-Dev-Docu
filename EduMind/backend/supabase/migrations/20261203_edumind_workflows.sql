-- EduMind institutional, collaboration, submission, notification, and audit migration

create table if not exists public.institutions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.syllabus_templates (
  id uuid primary key default gen_random_uuid(),
  course_code text not null unique,
  course_name text not null,
  units integer not null,
  prerequisite text,
  content jsonb not null
);

insert into public.syllabus_templates (course_code, course_name, units, prerequisite, content)
values (
  'RPASYST',
  'RPA Systems',
  3,
  null,
  '{"description":"RPA and low-code platforms for designing, building, integrating, and evaluating business automation solutions.","courseOutcomes":[{"id":"C1","statement":"Intro to RPA and low-code platforms and design/build automation solutions across business applications","alignment":"IT05, IT07, CS05, CS06"},{"id":"C2","statement":"Design and develop RPA solutions using low-code and rapid application development tools","alignment":"IT05, IT07, CS05, CS06"},{"id":"C3","statement":"Automate business processes across web, desktop, and mobile platforms to improve efficiency","alignment":"IT05, IT07, CS05, CS06"},{"id":"C4","statement":"Evaluate existing applications against end-user needs using given criteria","alignment":"IT04, CS02"},{"id":"C5","statement":"Integrate RPA workflows with existing systems and contribute to digital transformation initiatives","alignment":"IT05, IT07, CS05, CS06"},{"id":"C6","statement":"Implement common best practices in developing solutions","alignment":"IT05, IT07, CS05, CS06"}],"weeks":["W1 Course overview and expectations; Introduction to RPA: history, applications, benefits; low-code and no-code overview","W2 Introducing Rapid Application Development tool; OutSystems overview; Service Studio; introductory development","W3 Modeling data; Reactive UI development; Actions and flows","W4 Aggregates 101; Building screens with data","W5 Modeling data relationships; Data model integrity","W6 Development on project proposal","W7 MIDTERM EXAMINATION","W8-W11 Developing MVP application; technical design and documentation; OutSystems platform best practices; evaluate training course outcomes; team collaboration; implementing best practices","W12 Preparing pitch demo presentation; MVP application evaluation; evaluating implemented best practices","W13 FINAL PROJECT PRESENTATION"]}'::jsonb
) on conflict (course_code) do update set course_name=excluded.course_name, units=excluded.units, prerequisite=excluded.prerequisite, content=excluded.content;

alter table public.profiles add column if not exists institution_id uuid references public.institutions(id);
alter table public.profiles add column if not exists archived boolean not null default false;
alter table public.academic_documents add column if not exists institution_id uuid references public.institutions(id);

do $$ begin
  alter type public.edumind_role add value if not exists 'Educator';
exception when duplicate_object then null;
end $$;
do $$ begin
  alter type public.edumind_role add value if not exists 'Reviewer';
exception when duplicate_object then null;
end $$;
do $$ begin
  alter type public.edumind_role add value if not exists 'Admin';
exception when duplicate_object then null;
end $$;

create table if not exists public.syllabus_collaborators (
  id uuid primary key default gen_random_uuid(),
  syllabus_id uuid not null references public.academic_documents(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  invited_email text,
  role text not null check (role in ('viewer','editor')),
  invited_by uuid not null references public.profiles(id),
  status text not null default 'pending' check (status in ('pending','accepted','revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint collaborator_identity check (user_id is not null or invited_email is not null)
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  syllabus_id uuid not null references public.academic_documents(id) on delete cascade,
  revision_id uuid references public.document_revisions(id),
  submitted_by uuid not null references public.profiles(id),
  reviewer_id uuid not null references public.profiles(id),
  status text not null default 'Submitted' check (status in ('Submitted','Approved','Rejected')),
  feedback text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  message text not null,
  read boolean not null default false,
  email_sent boolean,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_entries (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  action text not null,
  target text,
  details jsonb not null default '{}'::jsonb,
  institution_id uuid references public.institutions(id),
  created_at timestamptz not null default now()
);

create index if not exists syllabus_collaborators_syllabus_idx on public.syllabus_collaborators(syllabus_id);
create index if not exists syllabus_collaborators_email_idx on public.syllabus_collaborators(lower(invited_email));
create index if not exists submissions_reviewer_idx on public.submissions(reviewer_id,status);
create index if not exists notifications_user_idx on public.notifications(user_id,read,created_at desc);
create index if not exists audit_entries_created_idx on public.audit_entries(created_at desc);
create index if not exists audit_entries_institution_idx on public.audit_entries(institution_id,created_at desc);

create or replace function public.profile_institution(target uuid)
returns uuid language sql stable security definer set search_path='' as $$
  select institution_id from public.profiles where auth_user_id = target limit 1;
$$;

create or replace function public.is_reviewer_or_admin()
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.profiles
    where auth_user_id=(select auth.uid()) and role in ('Reviewer','Admin') and not archived
  );
$$;

create or replace function public.is_syllabus_editor(target uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.academic_documents d
    where d.id=target and d.owner_id=(select auth.uid())
  ) or exists (
    select 1 from public.syllabus_collaborators c
    where c.syllabus_id=target and c.user_id=(select auth.uid())
      and c.role='editor' and c.status='accepted'
  );
$$;

create or replace function public.prevent_audit_mutation()
returns trigger language plpgsql set search_path='' as $$
begin
  raise exception 'Audit entries are append-only';
end;
$$;

drop trigger if exists audit_entries_append_only_update on public.audit_entries;
create trigger audit_entries_append_only_update before update or delete on public.audit_entries
for each row execute function public.prevent_audit_mutation();

alter table public.syllabus_collaborators enable row level security;
alter table public.submissions enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_entries enable row level security;

drop policy if exists syllabus_collaborators_owner on public.syllabus_collaborators;
create policy syllabus_collaborators_owner on public.syllabus_collaborators
for all to authenticated using (
  exists (select 1 from public.academic_documents d where d.id=syllabus_id and d.owner_id=(select auth.uid()))
) with check (
  exists (select 1 from public.academic_documents d where d.id=syllabus_id and d.owner_id=(select auth.uid()))
);

drop policy if exists syllabus_collaborators_read on public.syllabus_collaborators;
create policy syllabus_collaborators_read on public.syllabus_collaborators for select to authenticated
using (
  user_id=(select auth.uid()) or lower(invited_email)=lower(coalesce((select email from auth.users where id=(select auth.uid())),''))
);

drop policy if exists submissions_assigned_reviewer on public.submissions;
create policy submissions_assigned_reviewer on public.submissions
for select to authenticated using (
  reviewer_id=(select auth.uid())
  and not exists (
    select 1 from public.academic_documents d
    where d.id=syllabus_id and d.owner_id=(select auth.uid())
  )
);

drop policy if exists submissions_participants on public.submissions;
create policy submissions_participants on public.submissions
for select to authenticated using (
  public.owns_document(syllabus_id) or public.is_syllabus_editor(syllabus_id)
);

drop policy if exists submissions_create_editor on public.submissions;
create policy submissions_create_editor on public.submissions
for insert to authenticated with check (
  public.is_syllabus_editor(syllabus_id)
  and submitted_by=(select auth.uid())
);

drop policy if exists submissions_reviewer_decide on public.submissions;
create policy submissions_reviewer_decide on public.submissions
for update to authenticated using (
  reviewer_id=(select auth.uid())
) with check (
  reviewer_id=(select auth.uid())
);

drop policy if exists notifications_owner on public.notifications;
create policy notifications_owner on public.notifications
for all to authenticated using (user_id=(select auth.uid()))
with check (user_id=(select auth.uid()));

drop policy if exists audit_entries_admin on public.audit_entries;
create policy audit_entries_admin on public.audit_entries
for select to authenticated using (
  public.is_edumind_admin()
  and institution_id=public.profile_institution((select auth.uid()))
);
