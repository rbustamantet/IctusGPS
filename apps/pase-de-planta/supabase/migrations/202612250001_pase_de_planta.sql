-- Independent test registry. No records are copied from AppDeploy.
create table public.pdp_members (
  email text primary key check (email = lower(email) and length(email) <= 254),
  name text not null default '',
  role text not null check (role in ('owner', 'admin', 'staff')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.pdp_census (
  id boolean primary key default true check (id),
  state jsonb not null,
  revision bigint not null default 0 check (revision >= 0)
);
insert into public.pdp_census (state) values (jsonb_build_object(
  'revision', 0, 'extra', '[]'::jsonb, 'cases', '{}'::jsonb, 'updatedAt', null,
  'activitySince', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'recentEvents', '[]'::jsonb, 'activityTruncatedAt', null));
create table public.pdp_archive (
  id uuid primary key,
  record jsonb not null,
  discharged_at timestamptz not null default now()
);
create table public.pdp_daily (day date primary key, total integer not null check (total >= 0));
create table public.pdp_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  selected jsonb not null default '[]'::jsonb
);
create table public.pdp_privacy (
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  version text not null,
  accepted_at timestamptz not null default now(),
  ended_at timestamptz,
  primary key(user_id, session_id)
);
create table public.pdp_receipts (
  id uuid primary key,
  user_id uuid not null,
  fingerprint text not null,
  created_at timestamptz not null default now()
);
create table public.pdp_audit (
  id uuid primary key,
  actor_id uuid not null,
  action text not null,
  bed text,
  case_id text,
  created_at timestamptz not null default now()
);
-- Deny direct browser access, including to authenticated but unauthorized accounts.
alter table public.pdp_members enable row level security;
alter table public.pdp_census enable row level security;
alter table public.pdp_archive enable row level security;
alter table public.pdp_daily enable row level security;
alter table public.pdp_preferences enable row level security;
alter table public.pdp_privacy enable row level security;
alter table public.pdp_receipts enable row level security;
alter table public.pdp_audit enable row level security;
revoke all on table public.pdp_members, public.pdp_census, public.pdp_archive,
  public.pdp_daily, public.pdp_preferences, public.pdp_privacy, public.pdp_receipts,
  public.pdp_audit from anon, authenticated;
grant select, insert, update, delete on table public.pdp_members, public.pdp_census,
  public.pdp_archive, public.pdp_daily, public.pdp_preferences, public.pdp_privacy,
  public.pdp_receipts, public.pdp_audit to service_role;

-- Only the JWT-verifying Edge Function calls this function. The browser has no grant.
-- The complete mutation is validated by the shared domain model in the Edge Function.
-- One transaction serializes revision checks, archive, counters, receipt and audit.
create function public.pdp_commit(
  p_actor uuid, p_session uuid, p_expected bigint, p_request uuid,
  p_fingerprint text, p_next jsonb, p_archive jsonb,
  p_admission date, p_action text, p_bed text, p_case text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare current_state jsonb; current_revision bigint; member_role text; old_receipt public.pdp_receipts%rowtype;
begin
  select m.role into member_role from public.pdp_members m join auth.users u
    on lower(u.email) = m.email where u.id = p_actor and u.email_confirmed_at is not null and m.active;
  if member_role is null then raise exception 'not_authorized' using errcode = '42501'; end if;
  if not exists (select 1 from public.pdp_privacy where user_id=p_actor and session_id=p_session
    and version='pase-pruebas-2026-12-25-v1' and ended_at is null and accepted_at > now()-interval '24 hours')
    then raise exception 'privacy_required' using errcode = '42501'; end if;
  select state, revision into current_state, current_revision from public.pdp_census where id for update;
  select * into old_receipt from public.pdp_receipts where id=p_request;
  if found then
    if old_receipt.user_id <> p_actor or old_receipt.fingerprint <> p_fingerprint then
      raise exception 'duplicate_request' using errcode='40001'; end if;
    return current_state;
  end if;
  if current_revision <> p_expected then raise exception 'revision_conflict' using errcode='40001'; end if;
  if (p_next->>'revision')::bigint <> current_revision+1 or octet_length(p_next::text)>260000
    or jsonb_typeof(p_next->'cases') <> 'object' or jsonb_typeof(p_next->'extra') <> 'array'
    then raise exception 'invalid_state' using errcode='22023'; end if;
  if p_action in ('resetAdmissions','resetMap') then
    if member_role <> 'owner' then raise exception 'owner_required' using errcode='42501'; end if;
    delete from public.pdp_archive;
    delete from public.pdp_daily;
  end if;
  update public.pdp_census set state=p_next, revision=current_revision+1 where id;
  if p_archive is not null then
    insert into public.pdp_archive(id,record,discharged_at)
      values ((p_archive->>'id')::uuid,p_archive,(p_archive->>'dischargedAt')::timestamptz);
  end if;
  if p_admission is not null then
    insert into public.pdp_daily(day,total) values(p_admission,1)
      on conflict(day) do update set total=public.pdp_daily.total+1;
  end if;
  insert into public.pdp_receipts(id,user_id,fingerprint) values(p_request,p_actor,p_fingerprint);
  insert into public.pdp_audit(id,actor_id,action,bed,case_id) values(p_request,p_actor,p_action,p_bed,p_case);
  return p_next;
end;
$$;
revoke all on function public.pdp_commit(uuid,uuid,bigint,uuid,text,jsonb,jsonb,date,text,text,text) from public, anon, authenticated;
grant execute on function public.pdp_commit(uuid,uuid,bigint,uuid,text,jsonb,jsonb,date,text,text,text) to service_role;

create function public.pdp_manage_member(p_actor uuid, p_email text, p_remove boolean)
returns void language plpgsql security invoker set search_path = '' as $$
declare member_role text; target_role text;
begin
  select m.role into member_role from public.pdp_members m join auth.users u on lower(u.email)=m.email
    where u.id=p_actor and u.email_confirmed_at is not null and m.active;
  if member_role is null or member_role not in ('owner','admin') then
    raise exception 'admin_required' using errcode='42501'; end if;
  if p_email <> lower(p_email) or length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    then raise exception 'invalid_email' using errcode='22023'; end if;
  select role into target_role from public.pdp_members where email=p_email for update;
  if target_role is not null and target_role<>'staff' then
    raise exception 'protected_member' using errcode='42501'; end if;
  insert into public.pdp_members(email,role,active) values(p_email,'staff',not p_remove)
    on conflict(email) do update set active=excluded.active;
  insert into public.pdp_audit(id,actor_id,action,bed)
    values(gen_random_uuid(),p_actor,case when p_remove then 'revokeAccess' else 'authorizeAccess' end,p_email);
end;
$$;
revoke all on function public.pdp_manage_member(uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.pdp_manage_member(uuid,text,boolean) to service_role;
