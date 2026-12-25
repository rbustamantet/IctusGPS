-- Cancel an accidental discharge and restore its unchanged episode atomically.
create function public.pdp_restore(
  p_actor uuid,p_session uuid,p_expected bigint,p_request uuid,p_fingerprint text,
  p_next jsonb,p_archive_id uuid,p_original jsonb,p_bed text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare current_state jsonb; original jsonb; receipt public.pdp_receipts%rowtype; restored jsonb; result jsonb;
begin
  if pdp_private.member_identity(p_actor,null) is null then raise exception 'not_authorized' using errcode='42501'; end if;
  if not exists(select 1 from public.pdp_privacy where user_id=p_actor and session_id=p_session
    and version='pase-privacidad-2026-12-25-v2' and ended_at is null and accepted_at>now()-interval '24 hours')
    then raise exception 'privacy_required' using errcode='42501'; end if;
  select state into current_state from public.pdp_census where id for update;
  select * into receipt from public.pdp_receipts where id=p_request;
  if found then
    if receipt.user_id<>p_actor or receipt.fingerprint<>p_fingerprint then raise exception 'duplicate_request' using errcode='40001'; end if;
    return current_state;
  end if;
  if (current_state->>'revision')::bigint<>p_expected then raise exception 'revision_conflict' using errcode='40001'; end if;
  select record into original from public.pdp_archive where id=p_archive_id for update;
  if original is null or original<>p_original then raise exception 'archive_changed' using errcode='40001'; end if;
  if current_state->'cases' ? p_bed or exists(select 1 from jsonb_each(current_state->'cases') c where c.value->>'id'=p_archive_id::text)
    then raise exception 'occupied_or_active' using errcode='40001'; end if;
  restored:=p_next->'cases'->p_bed;
  if restored is null or restored->>'id'<>p_archive_id::text or restored->>'admission' is distinct from original->>'admission'
    or restored->'evolutions' is distinct from original->'evolutions'
    or restored->'tasks' is distinct from original->'tasks'
    or restored ? 'dischargedAt' then raise exception 'invalid_restoration' using errcode='22023'; end if;
  result:=public.pdp_commit(p_actor,p_session,p_expected,p_request,p_fingerprint,p_next,null,null,'restore',p_bed,p_archive_id::text);
  delete from public.pdp_archive where id=p_archive_id;
  return result;
end;
$$;
revoke all on function public.pdp_restore(uuid,uuid,bigint,uuid,text,jsonb,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.pdp_restore(uuid,uuid,bigint,uuid,text,jsonb,uuid,jsonb,text) to service_role;
