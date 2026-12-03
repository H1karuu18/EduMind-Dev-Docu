-- Operational schema for UC-01 through UC-04 data-driven views.

do $$ begin
  alter type public.edumind_role add value if not exists 'System Admin';
exception when duplicate_object then null;
end $$;

alter table public.profiles
  add column if not exists teaches_subject boolean not null default false;

alter table public.resources
  add column if not exists subject text,
  add column if not exists term text,
  add column if not exists institution_id uuid references public.institutions(id),
  add column if not exists attached_syllabus_id uuid references public.academic_documents(id) on delete cascade;

create table if not exists public.academic_terms (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id),
  name text not null,
  starts_on date not null,
  ends_on date not null,
  status text not null default 'Planned' check (status in ('Planned','Active','Closed')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint academic_terms_date_order check (ends_on > starts_on),
  constraint academic_terms_unique_name unique (institution_id,name)
);

create table if not exists public.course_sessions (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null references public.academic_terms(id),
  institution_id uuid not null references public.institutions(id),
  subject_code text not null,
  subject_name text not null,
  section text not null,
  reviewer_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint course_sessions_unique unique (term_id,subject_code,section)
);

create unique index if not exists institutions_name_unique on public.institutions(lower(name));

create index if not exists academic_terms_institution_status_idx
  on public.academic_terms(institution_id,status,starts_on);
create index if not exists course_sessions_reviewer_idx
  on public.course_sessions(reviewer_id,term_id);
create index if not exists resources_subject_term_idx
  on public.resources(subject,term,resource_type);

create or replace function public.is_system_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where auth_user_id=(select auth.uid())
      and role='System Admin'
      and not coalesce(archived,false)
  );
$$;

revoke all on function public.is_system_admin() from public;
grant execute on function public.is_system_admin() to authenticated;

create or replace function public.is_reviewer_or_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where auth_user_id=(select auth.uid())
      and not coalesce(archived,false)
      and (
        role='Reviewer'
        or (role='Educator' and teaches_subject)
      )
  );
$$;
revoke all on function public.is_reviewer_or_admin() from public;
grant execute on function public.is_reviewer_or_admin() to authenticated;

create or replace function public.is_institution_admin_for(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles actor
    join public.profiles target on target.auth_user_id=target_user_id
    where actor.auth_user_id=(select auth.uid())
      and actor.role='Admin'
      and not coalesce(actor.archived,false)
      and actor.institution_id=target.institution_id
  );
$$;
revoke all on function public.is_institution_admin_for(uuid) from public;
grant execute on function public.is_institution_admin_for(uuid) to authenticated;

create or replace function public.can_access_document(target_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not public.is_system_admin() and (
  exists (
    select 1 from public.academic_documents d
    where d.id=target_document_id and d.owner_id=(select auth.uid())
  )
  or exists (
    select 1 from public.academic_documents d
    join public.profiles admin_profile
      on admin_profile.auth_user_id=(select auth.uid())
      and admin_profile.role='Admin'
      and not coalesce(admin_profile.archived,false)
    where d.id=target_document_id
      and d.institution_id=admin_profile.institution_id
  )
  or exists (
    select 1 from public.syllabus_collaborators c
    where c.syllabus_id=target_document_id
      and c.user_id=(select auth.uid())
      and c.status='accepted'
  )
  or exists (
    select 1 from public.document_collaborators c
    where c.document_id=target_document_id and c.user_id=(select auth.uid())
  )
  or exists (
    select 1 from public.document_shares s
    where s.document_id=target_document_id
      and s.shared_with_user_id=(select auth.uid())
      and (s.expires_at is null or s.expires_at > now())
  )
  or exists (
    select 1 from public.submissions s
    where s.syllabus_id=target_document_id
      and s.reviewer_id=(select auth.uid())
      and s.submitted_by<>(select auth.uid())
      and not exists (
        select 1 from public.syllabus_collaborators c
        where c.syllabus_id=s.syllabus_id and c.user_id=(select auth.uid()) and c.status='accepted'
        union all
        select 1 from public.document_collaborators c
        where c.document_id=s.syllabus_id and c.user_id=(select auth.uid())
      )
  ));
$$;
revoke all on function public.can_access_document(uuid) from public;
grant execute on function public.can_access_document(uuid) to authenticated;

create or replace function public.can_edit_document(target_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not public.is_system_admin()
  and not exists (
    select 1 from public.profiles
    where auth_user_id=(select auth.uid()) and role='Admin'
  )
  and (
  exists (
    select 1 from public.academic_documents d
    where d.id=target_document_id
      and d.owner_id=(select auth.uid())
      and d.status not in ('submitted','in_review')
  )
  or exists (
    select 1 from public.syllabus_collaborators c
    join public.academic_documents d on d.id=c.syllabus_id
    where c.syllabus_id=target_document_id
      and c.user_id=(select auth.uid())
      and c.role='editor'
      and c.status='accepted'
      and d.status not in ('submitted','in_review')
  )
  or exists (
    select 1 from public.document_collaborators c
    join public.academic_documents d on d.id=c.document_id
    where c.document_id=target_document_id
      and c.user_id=(select auth.uid())
      and c.permission='editor'
      and d.status not in ('submitted','in_review')
  )
  or exists (
    select 1 from public.document_shares s
    join public.academic_documents d on d.id=s.document_id
    where s.document_id=target_document_id
      and s.shared_with_user_id=(select auth.uid())
      and s.permission='editor'
      and (s.expires_at is null or s.expires_at > now())
      and d.status not in ('submitted','in_review')
  ));
$$;
revoke all on function public.can_edit_document(uuid) from public;
grant execute on function public.can_edit_document(uuid) to authenticated;

drop policy if exists academic_documents_delete_owner on public.academic_documents;
create policy academic_documents_delete_owner on public.academic_documents
for delete to authenticated using (owner_id=(select auth.uid()));

drop policy if exists profiles_select_authorized on public.profiles;
create policy profiles_select_authorized on public.profiles
for select to authenticated using (
  auth_user_id=(select auth.uid())
  or public.is_institution_admin_for(auth_user_id)
);

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated
using (auth_user_id=(select auth.uid()) and not public.is_system_admin())
with check (auth_user_id=(select auth.uid()) and not public.is_system_admin());

drop policy if exists submissions_assigned_reviewer on public.submissions;
create policy submissions_assigned_reviewer on public.submissions
for select to authenticated using (
  reviewer_id=(select auth.uid())
  and submitted_by<>(select auth.uid())
  and not exists (
    select 1 from public.academic_documents d
    where d.id=syllabus_id and d.owner_id=(select auth.uid())
  )
  and not exists (
    select 1 from public.syllabus_collaborators c
    where c.syllabus_id=submissions.syllabus_id and c.user_id=(select auth.uid()) and c.status='accepted'
  )
  and not exists (
    select 1 from public.document_collaborators c
    where c.document_id=submissions.syllabus_id and c.user_id=(select auth.uid())
  )
);

create or replace function public.set_profile_archived(target_user_id uuid, archived_state boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_institution uuid;
  target_institution uuid;
  target_role public.edumind_role;
begin
  if target_user_id=(select auth.uid()) then
    raise exception 'You cannot archive your own account' using errcode='42501';
  end if;
  select institution_id into actor_institution
  from public.profiles where auth_user_id=(select auth.uid()) and role='Admin' and not archived;
  select institution_id,role into target_institution,target_role
  from public.profiles where auth_user_id=target_user_id;
  if actor_institution is null or target_institution is distinct from actor_institution then
    raise exception 'Account is outside your institution or access is denied' using errcode='42501';
  end if;
  if archived_state and target_role='Admin' and not exists (
    select 1 from public.profiles
    where institution_id=actor_institution and role='Admin' and not archived
      and auth_user_id<>target_user_id
  ) then
    raise exception 'The last institutional administrator cannot be archived' using errcode='23514';
  end if;
  update public.profiles set archived=archived_state where auth_user_id=target_user_id;
end;
$$;
revoke all on function public.set_profile_archived(uuid,boolean) from public;
grant execute on function public.set_profile_archived(uuid,boolean) to authenticated;

create or replace function public.commit_syllabus_revision(
  target_syllabus_id uuid,
  new_content jsonb,
  commit_message text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  current_doc public.academic_documents%rowtype;
  next_revision integer;
  revision_id uuid;
  section_diffs jsonb := '{}'::jsonb;
  section_name text;
begin
  if actor_id is null or length(trim(coalesce(commit_message,'')))=0 then
    raise exception 'Sign in and provide a commit message' using errcode='22023';
  end if;
  if not public.can_edit_document(target_syllabus_id) then
    raise exception 'You do not have edit access to this syllabus' using errcode='42501';
  end if;
  select * into current_doc from public.academic_documents where id=target_syllabus_id for update;
  if current_doc.id is null then raise exception 'Syllabus not found' using errcode='P0002'; end if;
  if current_doc.status in ('submitted','in_review') then
    raise exception 'Submitted syllabi cannot be edited' using errcode='42501';
  end if;

  foreach section_name in array array['course','course_outcomes','assessment_plan','course_outline'] loop
    if current_doc.content->section_name is distinct from new_content->section_name then
      section_diffs := section_diffs || jsonb_build_object(
        section_name,
        jsonb_build_object('before',current_doc.content->section_name,'after',new_content->section_name)
      );
    end if;
  end loop;

  select coalesce(max(revision_number),0)+1 into next_revision
  from public.document_revisions where document_id=target_syllabus_id;
  insert into public.document_revisions(document_id,author_id,revision_number,content,change_summary)
  values(target_syllabus_id,actor_id,next_revision,new_content,trim(commit_message))
  returning id into revision_id;
  update public.academic_documents
  set content=new_content, title=coalesce(new_content->'course'->>'code',title)
      || ' — ' || coalesce(new_content->'course'->>'name',title)
  where id=target_syllabus_id;
  insert into public.audit_entries(actor_id,action,target,details,institution_id)
  values(actor_id,'syllabus_revision_committed',target_syllabus_id::text,
    jsonb_build_object('revision_id',revision_id,'commit_message',trim(commit_message),'section_diffs',section_diffs),
    current_doc.institution_id);
  return revision_id;
end;
$$;
revoke all on function public.commit_syllabus_revision(uuid,jsonb,text) from public;
grant execute on function public.commit_syllabus_revision(uuid,jsonb,text) to authenticated;

create or replace function public.list_syllabus_reviewers(target_syllabus_id uuid)
returns table(user_id uuid,full_name text,email text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_user uuid;
  owner_institution uuid;
begin
  select d.owner_id,p.institution_id into owner_user,owner_institution
  from public.academic_documents d
  join public.profiles p on p.auth_user_id=d.owner_id
  where d.id=target_syllabus_id;
  if owner_user is null or owner_user<>(select auth.uid()) then
    raise exception 'Only the syllabus owner can list reviewers' using errcode='42501';
  end if;
  return query
    select p.auth_user_id,p.full_name,p.email
    from public.profiles p
    where p.institution_id=owner_institution
      and not p.archived
      and (p.role='Reviewer' or (p.role='Educator' and p.teaches_subject))
      and p.auth_user_id<>owner_user
      and not exists (
        select 1 from public.syllabus_collaborators c
        where c.syllabus_id=target_syllabus_id and c.user_id=p.auth_user_id and c.status='accepted'
      )
      and not exists (
        select 1 from public.document_collaborators c
        where c.document_id=target_syllabus_id and c.user_id=p.auth_user_id
      )
    order by p.full_name;
end;
$$;
revoke all on function public.list_syllabus_reviewers(uuid) from public;
grant execute on function public.list_syllabus_reviewers(uuid) to authenticated;

create or replace function public.submit_syllabus_for_review(
  target_syllabus_id uuid,
  assigned_reviewer_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  doc public.academic_documents%rowtype;
  latest_revision uuid;
  submission_id uuid;
  reviewer public.profiles%rowtype;
  outcome jsonb;
begin
  if actor_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into doc from public.academic_documents where id=target_syllabus_id for update;
  if doc.id is null or doc.owner_id<>actor_id then
    raise exception 'Only the syllabus owner can submit it' using errcode='42501';
  end if;
  if doc.status in ('submitted','in_review','approved') then
    raise exception 'This syllabus cannot be submitted in its current state' using errcode='23514';
  end if;
  if coalesce(doc.content->'course'->>'code','')='' or coalesce(doc.content->'course'->>'name','')=''
     or coalesce(doc.content->'course'->>'term','')='' or coalesce(doc.content->'course'->>'units','')='' then
    raise exception 'Complete course code, name, term, and units before submission' using errcode='23514';
  end if;
  if jsonb_typeof(doc.content->'course_outline')<>'array'
     or jsonb_array_length(coalesce(doc.content->'course_outline','[]'::jsonb))=0
     or jsonb_typeof(doc.content->'course_outcomes')<>'array'
     or jsonb_array_length(coalesce(doc.content->'course_outcomes','[]'::jsonb))=0 then
    raise exception 'Course outcomes and course outline are required' using errcode='23514';
  end if;
  if exists (
    select 1 from jsonb_array_elements(doc.content->'course_outcomes') co
    where not exists (
      select 1 from jsonb_array_elements(doc.content->'course_outline') row
      where coalesce((row->>'is_milestone')::boolean,false)=false
        and coalesce(row->'co_clo_aligned','[]'::jsonb) ? (co->>'id')
    )
  ) then raise exception 'Every course outcome must be covered by at least one non-milestone week' using errcode='23514'; end if;
  if exists (
    select 1 from jsonb_array_elements(doc.content->'course_outline') row
    where coalesce(row->>'is_milestone','false')<>'true'
      and (
        jsonb_array_length(coalesce(row->'topics','[]'::jsonb))=0
        or jsonb_array_length(coalesce(row->'learning_activities','[]'::jsonb))=0
        or jsonb_array_length(coalesce(row->'learning_outcomes','[]'::jsonb))=0
        or jsonb_array_length(coalesce(row->'co_clo_aligned','[]'::jsonb))=0
        or jsonb_array_length(coalesce(row->'instructional_materials','[]'::jsonb))=0
        or jsonb_array_length(coalesce(row->'deliverables_outcomes','[]'::jsonb))=0
        or jsonb_array_length(coalesce(row->'assessment','[]'::jsonb))=0
      )
  ) then raise exception 'Complete all course outline fields before submission' using errcode='23514'; end if;
  if abs(coalesce((
    select sum((item->>'weight')::numeric) from jsonb_array_elements(doc.content->'assessment_plan') item
  ),0)-100)>0.000001 then
    raise exception 'Assessment plan weights must total 100 percent' using errcode='23514';
  end if;

  select * into reviewer from public.profiles
  where auth_user_id=assigned_reviewer_id
    and institution_id=public.profile_institution(actor_id)
    and not archived
    and (role='Reviewer' or (role='Educator' and teaches_subject));
  if reviewer.auth_user_id is null
    or assigned_reviewer_id=actor_id
    or exists (
      select 1 from public.syllabus_collaborators c
      where c.syllabus_id=target_syllabus_id and c.user_id=assigned_reviewer_id and c.status='accepted'
    )
    or exists (
      select 1 from public.document_collaborators c
      where c.document_id=target_syllabus_id and c.user_id=assigned_reviewer_id
    ) then
    raise exception 'Choose an eligible Reviewer who is not the owner or a collaborator' using errcode='23514';
  end if;

  select id into latest_revision from public.document_revisions
  where document_id=target_syllabus_id order by revision_number desc limit 1;
  insert into public.submissions(syllabus_id,revision_id,submitted_by,reviewer_id,status)
  values(target_syllabus_id,latest_revision,actor_id,assigned_reviewer_id,'Submitted')
  returning id into submission_id;
  update public.academic_documents set status='submitted' where id=target_syllabus_id;

  insert into public.notifications(user_id,type,title,message,metadata)
  values
    (assigned_reviewer_id,'submission','Syllabus submitted for review',doc.title,jsonb_build_object('syllabus_id',target_syllabus_id,'submission_id',submission_id)),
    (actor_id,'submission','Syllabus submitted',doc.title,jsonb_build_object('syllabus_id',target_syllabus_id,'submission_id',submission_id));
  insert into public.notifications(user_id,type,title,message,metadata)
  select c.user_id,'submission','Syllabus submitted for review',doc.title,
    jsonb_build_object('syllabus_id',target_syllabus_id,'submission_id',submission_id)
  from public.syllabus_collaborators c
  where c.syllabus_id=target_syllabus_id and c.status='accepted' and c.user_id is not null;
  insert into public.audit_entries(actor_id,action,target,details,institution_id)
  values(actor_id,'syllabus_submitted',target_syllabus_id::text,
    jsonb_build_object('submission_id',submission_id,'reviewer_id',assigned_reviewer_id),doc.institution_id);
  return submission_id;
end;
$$;
revoke all on function public.submit_syllabus_for_review(uuid,uuid) from public;
grant execute on function public.submit_syllabus_for_review(uuid,uuid) to authenticated;

create or replace function public.decide_syllabus_submission(
  target_submission_id uuid,
  decision text,
  feedback text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  submission public.submissions%rowtype;
  doc public.academic_documents%rowtype;
  next_revision integer;
  decision_status text;
begin
  if decision not in ('Approved','Rejected') then
    raise exception 'Decision must be Approved or Rejected' using errcode='22023';
  end if;
  if decision='Rejected' and length(trim(coalesce(feedback,'')))=0 then
    raise exception 'Feedback is required when returning a syllabus' using errcode='22023';
  end if;
  select * into submission from public.submissions
  where id=target_submission_id for update;
  if submission.id is null or submission.reviewer_id<>actor_id
    or submission.status<>'Submitted'
    or not public.is_reviewer_or_admin()
    or submission.submitted_by=actor_id
    or exists (
      select 1 from public.syllabus_collaborators c
      where c.syllabus_id=submission.syllabus_id and c.user_id=actor_id and c.status='accepted'
    )
    or exists (
      select 1 from public.document_collaborators c
      where c.document_id=submission.syllabus_id and c.user_id=actor_id
    )
  then raise exception 'This submission is not assigned to you or a conflict of interest exists' using errcode='42501'; end if;

  select * into doc from public.academic_documents where id=submission.syllabus_id for update;
  update public.submissions set status=decision,feedback=nullif(trim(coalesce(feedback,'')),''),decided_at=now()
  where id=target_submission_id;
  decision_status := case when decision='Approved' then 'approved' else 'returned' end;
  update public.academic_documents set status=decision_status::public.document_status where id=doc.id;

  select coalesce(max(revision_number),0)+1 into next_revision
  from public.document_revisions where document_id=doc.id;
  insert into public.document_revisions(document_id,author_id,revision_number,content,change_summary)
  values(doc.id,actor_id,next_revision,doc.content,
    case when decision='Approved' then 'Approved by Reviewer' else 'Returned for revision: '||trim(feedback) end);

  insert into public.notifications(user_id,type,title,message,metadata)
  values(doc.owner_id,lower(decision),'Syllabus '||lower(decision),coalesce(nullif(trim(feedback),''),doc.title),
    jsonb_build_object('syllabus_id',doc.id,'submission_id',target_submission_id));
  insert into public.notifications(user_id,type,title,message,metadata)
  select c.user_id,lower(decision),'Syllabus '||lower(decision),coalesce(nullif(trim(feedback),''),doc.title),
    jsonb_build_object('syllabus_id',doc.id,'submission_id',target_submission_id)
  from public.syllabus_collaborators c
  where c.syllabus_id=doc.id and c.status='accepted' and c.user_id is not null;
  insert into public.audit_entries(actor_id,action,target,details,institution_id)
  values(actor_id,case when decision='Approved' then 'syllabus_approved' else 'syllabus_returned' end,
    doc.id::text,jsonb_build_object('submission_id',target_submission_id,'feedback',feedback),doc.institution_id);
end;
$$;
revoke all on function public.decide_syllabus_submission(uuid,text,text) from public;
grant execute on function public.decide_syllabus_submission(uuid,text,text) to authenticated;

grant select on public.syllabus_collaborators, public.submissions, public.notifications,
  public.audit_entries, public.academic_terms, public.course_sessions to authenticated;
grant insert,update,delete on public.syllabus_collaborators to authenticated;
grant update on public.notifications to authenticated;
grant insert,update,delete on public.academic_terms, public.course_sessions to authenticated;

create or replace function public.log_ai_generation(target_syllabus_id uuid, model_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  institution uuid;
begin
  if not public.can_edit_document(target_syllabus_id) then
    raise exception 'You do not have edit access to this syllabus' using errcode='42501';
  end if;
  select institution_id into institution
  from public.academic_documents where id=target_syllabus_id;
  insert into public.audit_entries(actor_id,action,target,details,institution_id)
  values((select auth.uid()),'ai_generation',target_syllabus_id::text,
    jsonb_build_object('syllabus_id',target_syllabus_id,'model',model_name),institution);
end;
$$;
revoke all on function public.log_ai_generation(uuid,text) from public;
grant execute on function public.log_ai_generation(uuid,text) to authenticated;
create or replace function public.set_profile_role(
  target_user_id uuid,
  new_role public.edumind_role
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_institution uuid;
  target_institution uuid;
  target_role public.edumind_role;
begin
  if new_role not in ('Educator','Reviewer','Admin') then
    raise exception 'Institutional administrators may assign only Educator, Reviewer, or Admin'
      using errcode='42501';
  end if;
  select institution_id into actor_institution
  from public.profiles
  where auth_user_id=(select auth.uid()) and role='Admin' and not archived;
  if actor_institution is null then
    raise exception 'Only an institutional administrator can change roles'
      using errcode='42501';
  end if;

  select institution_id, role into target_institution, target_role
  from public.profiles where auth_user_id=target_user_id;
  if not found or target_institution is distinct from actor_institution then
    raise exception 'Account not found in your institution' using errcode='P0002';
  end if;
  if target_user_id=(select auth.uid()) and new_role <> 'Admin' then
    raise exception 'You cannot remove your own administrator role' using errcode='42501';
  end if;
  if target_role='Admin' and new_role <> 'Admin' and not exists (
    select 1 from public.profiles
    where institution_id=actor_institution and role='Admin' and not archived
      and auth_user_id <> target_user_id
  ) then
    raise exception 'The last institutional administrator cannot be removed' using errcode='23514';
  end if;

  update public.profiles set role=new_role where auth_user_id=target_user_id;
end;
$$;

revoke all on function public.set_profile_role(uuid,public.edumind_role) from public;
grant execute on function public.set_profile_role(uuid,public.edumind_role) to authenticated;

create or replace function public.prevent_overlapping_active_terms()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status='Active' and exists (
    select 1 from public.academic_terms t
    where t.institution_id=new.institution_id
      and t.status='Active'
      and t.id is distinct from new.id
      and daterange(t.starts_on,t.ends_on,'[]') && daterange(new.starts_on,new.ends_on,'[]')
  ) then
    raise exception 'Active academic term dates cannot overlap'
      using errcode='23514';
  end if;
  return new;
end;
$$;

drop trigger if exists academic_terms_no_overlap on public.academic_terms;
create trigger academic_terms_no_overlap
before insert or update of institution_id,starts_on,ends_on,status
on public.academic_terms
for each row execute function public.prevent_overlapping_active_terms();

drop trigger if exists set_updated_at on public.academic_terms;
create trigger set_updated_at before update on public.academic_terms
for each row execute function public.set_updated_at();

alter table public.academic_terms enable row level security;
alter table public.course_sessions enable row level security;

drop policy if exists academic_terms_read_institution on public.academic_terms;
create policy academic_terms_read_institution on public.academic_terms
for select to authenticated using (
  institution_id=public.profile_institution((select auth.uid()))
);
drop policy if exists academic_terms_admin_manage on public.academic_terms;
create policy academic_terms_admin_manage on public.academic_terms
for all to authenticated
using (
  institution_id=public.profile_institution((select auth.uid()))
  and exists (
    select 1 from public.profiles p
    where p.auth_user_id=(select auth.uid()) and p.role='Admin' and not p.archived
  )
)
with check (
  institution_id=public.profile_institution((select auth.uid()))
  and created_by=(select auth.uid())
);

drop policy if exists course_sessions_institution_read on public.course_sessions;
create policy course_sessions_institution_read on public.course_sessions
for select to authenticated using (
  institution_id=public.profile_institution((select auth.uid()))
);
drop policy if exists course_sessions_reviewer_manage on public.course_sessions;
create policy course_sessions_reviewer_manage on public.course_sessions
for all to authenticated
using (
  reviewer_id=(select auth.uid())
  and public.is_reviewer_or_admin()
  and exists (select 1 from public.academic_terms t where t.id=term_id and t.status='Active')
)
with check (
  reviewer_id=(select auth.uid())
  and public.is_reviewer_or_admin()
  and exists (
    select 1 from public.academic_terms t
    where t.id=term_id and t.status='Active'
      and t.institution_id=public.profile_institution((select auth.uid()))
  )
);

drop policy if exists audit_entries_system_admin_read on public.audit_entries;
create policy audit_entries_system_admin_read on public.audit_entries
for select to authenticated using (public.is_system_admin());

drop policy if exists resources_read_institution on public.resources;
drop policy if exists resources_select_authorized on public.resources;
create policy resources_select_authorized on public.resources
for select to authenticated using (
  not public.is_system_admin()
  and (
    owner_id=(select auth.uid())
    or (owner_id is null and institution_id=public.profile_institution((select auth.uid())))
    or institution_id=public.profile_institution((select auth.uid()))
    or (attached_syllabus_id is not null and public.can_access_document(attached_syllabus_id))
  )
);
insert into storage.buckets(id,name,public,allowed_mime_types)
values (
  'resources',
  'resources',
  false,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do update
set public=false, allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists resource_files_read_authorized on storage.objects;
create policy resource_files_read_authorized on storage.objects
for select to authenticated using (
  bucket_id='resources'
  and exists (
    select 1 from public.resources r
    where r.storage_path=name
      and (r.owner_id=(select auth.uid()) or r.owner_id is null
        or r.institution_id=public.profile_institution((select auth.uid())))
  )
);

drop policy if exists resource_files_insert_own_folder on storage.objects;
create policy resource_files_insert_own_folder on storage.objects
for insert to authenticated with check (
  bucket_id='resources'
  and (storage.foldername(name))[1]=(select auth.uid())::text
);

drop policy if exists resource_files_delete_own_folder on storage.objects;
create policy resource_files_delete_own_folder on storage.objects
for delete to authenticated using (
  bucket_id='resources'
  and (storage.foldername(name))[1]=(select auth.uid())::text
);
