-- A dedicated credential grants only the four clinical assistant operations.
-- Store its SHA-256 digest here; the raw credential lives only in the Site secret.
create table public.pdp_connectors (
  id text primary key,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  email text not null references public.pdp_members(email),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.pdp_connectors enable row level security;
revoke all on table public.pdp_connectors from public, anon, authenticated;
grant select,insert,update,delete on table public.pdp_connectors to service_role;

create function public.pdp_connector_identity(p_hash text,p_site_user text,p_email text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare identity jsonb;
begin
  if p_site_user is null or length(p_site_user) not between 1 and 200
    or p_email is null or p_email<>lower(p_email) then
    raise exception 'connector_not_authorized' using errcode='42501'; end if;
  -- The Site verifies its caller. The credential is independently restricted to
  -- one existing, confirmed and active team member, not the whole team.
  select jsonb_build_object('user_id',u.id,'name',m.name) into identity
    from public.pdp_connectors c join public.pdp_members m on m.email=c.email
    join auth.users u on lower(u.email)=m.email
    where c.token_hash=p_hash and c.active and m.active and c.email=p_email
      and u.email_confirmed_at is not null
    for share of c,m;
  if identity is null then raise exception 'connector_not_authorized' using errcode='42501'; end if;
  return identity;
end;
$$;
revoke all on function public.pdp_connector_identity(text,text,text) from public,anon,authenticated;
grant execute on function public.pdp_connector_identity(text,text,text) to service_role;

create function public.pdp_connector_commit(p_hash text,p_site_user text,p_email text,
  p_expected bigint,p_request uuid,p_fingerprint text,p_next jsonb,p_admission date,
  p_action text,p_bed text,p_case text,p_confirmed boolean,p_anonymized boolean,p_notice text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare identity jsonb; actor uuid; result jsonb;
begin
  identity:=public.pdp_connector_identity(p_hash,p_site_user,p_email);
  actor:=(identity->>'user_id')::uuid;
  if p_confirmed is distinct from true or p_anonymized is distinct from true
    or p_notice is distinct from 'pase-privacidad-2026-12-25-v2' then
    raise exception 'privacy_required' using errcode='42501'; end if;
  if p_action not in ('admit','evolve') or p_action is null then
    raise exception 'connector_action_denied' using errcode='42501'; end if;
  -- Explicit anonymization and confirmation in the assistant apply to this
  -- operation only. No browser session is created or renewed by the connector.
  insert into public.pdp_privacy(user_id,session_id,version,accepted_at,ended_at)
    values(actor,p_request,p_notice,now(),null)
    on conflict(user_id,session_id) do update set version=p_notice,accepted_at=now(),ended_at=null;
  result:=public.pdp_commit(actor,p_request,p_expected,p_request,p_fingerprint,p_next,
    null,p_admission,p_action,p_bed,p_case);
  update public.pdp_privacy set ended_at=now() where user_id=actor and session_id=p_request;
  return result;
end;
$$;
revoke all on function public.pdp_connector_commit(text,text,text,bigint,uuid,text,jsonb,date,text,text,text,boolean,boolean,text)
  from public,anon,authenticated;
grant execute on function public.pdp_connector_commit(text,text,text,bigint,uuid,text,jsonb,date,text,text,text,boolean,boolean,text)
  to service_role;
