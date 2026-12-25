-- A narrowly scoped server lookup, not a grant on auth.users.
create schema if not exists pdp_private;
revoke all on schema pdp_private from public,anon,authenticated;
grant usage on schema pdp_private to service_role;
create function pdp_private.member_identity(p_actor uuid,p_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare identity jsonb;
begin
  if p_actor is null and p_email is null then return null; end if;
  select jsonb_build_object('user_id',u.id,'name',m.name,'role',m.role) into identity
    from public.pdp_members m join auth.users u on lower(u.email)=m.email
    where m.active and u.email_confirmed_at is not null
      and (p_actor is null or u.id=p_actor) and (p_email is null or m.email=p_email)
    for share of m,u;
  return identity;
end;
$$;
revoke all on function pdp_private.member_identity(uuid,text) from public,anon,authenticated;
grant execute on function pdp_private.member_identity(uuid,text) to service_role;

-- Require acknowledgment of the current non-identification notice. Existing data and permissions are preserved.
create or replace function public.pdp_commit(
  p_actor uuid, p_session uuid, p_expected bigint, p_request uuid,
  p_fingerprint text, p_next jsonb, p_archive jsonb,
  p_admission date, p_action text, p_bed text, p_case text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare current_state jsonb; current_revision bigint; member_role text; old_receipt public.pdp_receipts%rowtype;
begin
  member_role:=pdp_private.member_identity(p_actor,null)->>'role';
  if member_role is null then raise exception 'not_authorized' using errcode = '42501'; end if;
  if not exists (select 1 from public.pdp_privacy where user_id=p_actor and session_id=p_session
    and version='pase-privacidad-2026-12-25-v2' and ended_at is null and accepted_at > now()-interval '24 hours')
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

create or replace function public.pdp_manage_member(p_actor uuid, p_email text, p_remove boolean)
returns void language plpgsql security invoker set search_path = '' as $$
declare member_role text; target_role text;
begin
  member_role:=pdp_private.member_identity(p_actor,null)->>'role';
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


create or replace function public.pdp_connector_identity(p_hash text,p_site_user text,p_email text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare identity jsonb; connector_email text;
begin
  if p_site_user is null or length(p_site_user) not between 1 and 200
    or p_email is null or p_email<>lower(p_email) then
    raise exception 'connector_not_authorized' using errcode='42501'; end if;
  select c.email into connector_email from public.pdp_connectors c join public.pdp_members m on m.email=c.email
    where c.token_hash=p_hash and c.active and m.active and c.email=p_email for share of c,m;
  if connector_email is null then raise exception 'connector_not_authorized' using errcode='42501'; end if;
  identity:=pdp_private.member_identity(null,connector_email);
  if identity is null then raise exception 'connector_not_authorized' using errcode='42501'; end if;
  return identity;
end;
$$;
