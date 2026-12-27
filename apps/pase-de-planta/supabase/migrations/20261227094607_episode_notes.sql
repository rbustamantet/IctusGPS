-- Run as one transaction, after 20261226222808_patient_selection.
-- Keep the existing service-only JSON contract for the web, connector and restore.
set local lock_timeout = '5s';
lock table public.pdp_census in access exclusive mode;
lock table public.pdp_preferences in share row exclusive mode;
-- Recovery snapshot for exactly the tables touched by this change, in the same project.
-- Also retain it if the release is rolled back. No grants to the API or service accounts.
create table if not exists pdp_private.pre_episode_notes (
  saved_at timestamptz primary key default clock_timestamp(),
  revision bigint not null, state jsonb not null, preferences jsonb not null,
  commit_definition text not null
);
alter table pdp_private.pre_episode_notes enable row level security;
revoke all on pdp_private.pre_episode_notes from public,anon,authenticated,service_role;
insert into pdp_private.pre_episode_notes(revision,state,preferences,commit_definition)
  select revision,state,
    coalesce((select jsonb_agg(to_jsonb(p) order by p.user_id) from public.pdp_preferences p),'[]'::jsonb),
    pg_get_functiondef('public.pdp_commit(uuid,uuid,bigint,uuid,text,jsonb,jsonb,date,text,text,text)'::regprocedure)
  from public.pdp_census where id;
do $$
begin
  if not exists (select 1 from public.pdp_census c join pdp_private.pre_episode_notes b
    on b.revision=c.revision and b.state=c.state where c.id
    and b.preferences=coalesce((select jsonb_agg(to_jsonb(p) order by p.user_id) from public.pdp_preferences p),'[]'::jsonb))
    then raise exception 'snapshot_failed'; end if;
end $$;
alter table public.pdp_census set schema pdp_private;

create table pdp_private.episode_notes (
  episode text primary key,
  notes jsonb not null check (jsonb_typeof(notes)='array')
);
alter table pdp_private.episode_notes enable row level security;
revoke all on pdp_private.episode_notes from public,anon,authenticated;
grant select,insert,update,delete on pdp_private.episode_notes to service_role;

-- Read all pieces in one snapshot. An episode without notes can legitimately have no array.
create function pdp_private.with_notes(census jsonb) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_set(census,'{cases}',coalesce(jsonb_object_agg(c.key,
    case when n.episode is null then c.value
         else jsonb_set(c.value,'{evolutions}',n.notes) end),'{}'::jsonb))
  from jsonb_each(census->'cases') c
  left join pdp_private.episode_notes n on n.episode=c.value->>'id';
$$;
revoke all on function pdp_private.with_notes(jsonb) from public,anon,authenticated;
grant execute on function pdp_private.with_notes(jsonb) to service_role;

create view public.pdp_census with (security_invoker = true) as
  select id,pdp_private.with_notes(state) as state,revision from pdp_private.pdp_census;
revoke all on public.pdp_census from public,anon,authenticated,service_role;
grant select,update on public.pdp_census to service_role;

-- Existing commit/restore code locks the singleton before writing. Do not lose or
-- truncate a previously saved array when another writer sends a stale projection.
create function pdp_private.save_snapshot() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare compact jsonb; body jsonb := new.state;
begin
  perform 1 from pdp_private.pdp_census where id and revision=old.revision for update;
  if not found then raise exception 'revision_conflict' using errcode='40001'; end if;
  if new.id is distinct from true or jsonb_typeof(body->'cases') is distinct from 'object'
    or (body->>'revision')::bigint is distinct from new.revision
    or exists(select 1 from jsonb_each(body->'cases') c
      where nullif(c.value->>'id','') is null or
      (c.value ? 'evolutions' and jsonb_typeof(c.value->'evolutions') <> 'array'))
    or exists(select 1 from jsonb_each(body->'cases') c group by c.value->>'id' having count(*)>1)
    then raise exception 'invalid_state' using errcode='22023'; end if;

  if exists(select 1 from jsonb_each(body->'cases') c
      join pdp_private.episode_notes n on n.episode=c.value->>'id'
      where c.value->'evolutions' is distinct from n.notes and
        (not (c.value ? 'evolutions') or exists (
          select 1 from jsonb_array_elements(n.notes) with ordinality prior(note,idx)
          where c.value->'evolutions'->(prior.idx::int - 1) is distinct from prior.note)))
    then raise exception 'missing_notes' using errcode='40001'; end if;
  insert into pdp_private.episode_notes as t(episode,notes)
    select c.value->>'id',c.value->'evolutions' from jsonb_each(body->'cases') c
    where c.value ? 'evolutions'
    on conflict(episode) do update set notes=excluded.notes where t.notes is distinct from excluded.notes;
  -- Discharge archives the complete episode in pdp_commit, within this same transaction.
  delete from pdp_private.episode_notes n where not exists(
    select 1 from jsonb_each(body->'cases') c where c.value->>'id'=n.episode
  );
  select jsonb_set(body,'{cases}',coalesce(jsonb_object_agg(c.key,c.value-'evolutions'),'{}'::jsonb))
    into compact from jsonb_each(body->'cases') c;
  update pdp_private.pdp_census set state=compact,revision=new.revision where id;
  return new;
end;
$$;
revoke all on function pdp_private.save_snapshot() from public,anon,authenticated;
grant execute on function pdp_private.save_snapshot() to service_role;
create trigger save_snapshot instead of update on public.pdp_census
  for each row execute function pdp_private.save_snapshot();

-- Preserve the installed membership, session, receipt, audit and conflict checks.
-- Refuse an unknown version rather than overwriting a different commit function.
do $$
declare definition text; revised text; original jsonb;
begin
  definition:=pg_get_functiondef('public.pdp_commit(uuid,uuid,bigint,uuid,text,jsonb,jsonb,date,text,text,text)'::regprocedure);
  revised:=replace(definition,' or octet_length(p_next::text)>260000','');
  if revised=definition then raise exception 'unexpected_commit_version'; end if;
  execute revised;
  select state into strict original from pdp_private.pdp_census where id;
  update public.pdp_census set state=original where id;
  if (select state from public.pdp_census where id) is distinct from original then
    raise exception 'census_roundtrip_failed';
  end if;
end $$;
do $$
declare backup pdp_private.pre_episode_notes%rowtype;
begin
  select * into strict backup from pdp_private.pre_episode_notes order by saved_at desc limit 1;
  if (select state from public.pdp_census where id) is distinct from backup.state
    or (select revision from public.pdp_census where id) is distinct from backup.revision
    or coalesce((select jsonb_agg(to_jsonb(p) order by p.user_id) from public.pdp_preferences p),'[]'::jsonb)
        is distinct from backup.preferences
    or exists(select 1 from public.pdp_preferences p where public.pdp_my_census(p.user_id)
       is distinct from jsonb_build_object('census',backup.state,'caseIds',p.selected))
    or has_table_privilege('service_role','pdp_private.pre_episode_notes','select')
    or has_table_privilege('authenticated','public.pdp_census','select')
    or has_table_privilege('anon','public.pdp_census','select')
    then raise exception 'snapshot_comparison_failed'; end if;
end $$;
notify pgrst, 'reload schema';
