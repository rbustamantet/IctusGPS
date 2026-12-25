-- Require acknowledgment of the current non-identification notice. Existing data and permissions are preserved.
create or replace function public.pdp_commit(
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
