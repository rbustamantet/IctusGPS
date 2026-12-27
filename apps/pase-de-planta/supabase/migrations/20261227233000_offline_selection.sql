-- Delta + receipt in the same transaction. The selection is private, not a census revision.
create function public.pdp_offline_selection(p_actor uuid,p_session uuid,p_request uuid,
  p_fingerprint text,p_add jsonb,p_remove jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare active_cases jsonb; prior public.pdp_receipts%rowtype; merged jsonb;
begin
  if not exists (select 1 from public.pdp_members m join auth.users u on lower(u.email)=m.email
      where u.id=p_actor and u.email_confirmed_at is not null and m.active)
    or not exists (select 1 from public.pdp_privacy where user_id=p_actor and session_id=p_session
      and version='pase-privacidad-2026-12-25-v2' and ended_at is null and accepted_at>now()-interval '24 hours')
    then raise exception 'not_authorized' using errcode='42501'; end if;
  select state->'cases' into strict active_cases from public.pdp_census where id for update;
  select * into prior from public.pdp_receipts where id=p_request;
  if found then
    if prior.user_id<>p_actor or prior.fingerprint<>p_fingerprint then
      raise exception 'duplicate_request' using errcode='40001'; end if;
    return;
  end if;
  if jsonb_typeof(p_add) is distinct from 'array' or jsonb_typeof(p_remove) is distinct from 'array'
    or jsonb_array_length(p_add)>150 or jsonb_array_length(p_remove)>150 then
    raise exception 'invalid_selection' using errcode='22023'; end if;
  select coalesce(jsonb_agg(item),'[]'::jsonb) into merged from (
    select distinct value->>'id' as item from jsonb_each(active_cases)
    where (coalesce((select selected from public.pdp_preferences where user_id=p_actor),'[]'::jsonb)
      || p_add) ? (value->>'id') and not (p_remove ? (value->>'id'))
  ) selection;
  perform public.pdp_save_selection(p_actor,merged);
  insert into public.pdp_receipts(id,user_id,fingerprint) values(p_request,p_actor,p_fingerprint);
end;
$$;
revoke all on function public.pdp_offline_selection(uuid,uuid,uuid,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.pdp_offline_selection(uuid,uuid,uuid,text,jsonb,jsonb) to service_role;
