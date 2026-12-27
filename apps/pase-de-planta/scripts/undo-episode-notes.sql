-- Only for 20261227094607_episode_notes, before later schema changes.
-- Run atomically with writers paused. Fail closed if data cannot fit the old release.
begin;
set local lock_timeout = '5s';
lock table pdp_private.pdp_census, pdp_private.episode_notes in access exclusive mode;
do $$
declare original jsonb; definition text; revised text; compact_size bigint;
begin
  select state into strict original from public.pdp_census where id;
  -- PostgreSQL inserts spaces after separators. Count only those outside strings.
  -- Refuse unknown numeric formats rather than guessing how JS renders them.
  with recursive parts(v) as (
    select original
    union all
    select child.v from parts p cross join lateral (
      select value v from jsonb_each(case jsonb_typeof(p.v) when 'object' then p.v else '{}'::jsonb end)
      union all
      select value from jsonb_array_elements(case jsonb_typeof(p.v) when 'array' then p.v else '[]'::jsonb end)
    ) child
  )
  select case when bool_or(jsonb_typeof(v)='number' and v::text !~ '^-?[0-9]{1,15}$') then null else
    octet_length(original::text) - sum(case jsonb_typeof(v)
      when 'object' then greatest(0,2*(select count(*) from jsonb_object_keys(v))-1)
      when 'array' then greatest(0,jsonb_array_length(v)-1)
      else 0 end) end into compact_size from parts;
  if compact_size is null or compact_size>220000 or octet_length(original::text)>260000 then
    raise exception 'rollback_exceeds_old_capacity';
  end if;
  if exists(select 1 from pdp_private.episode_notes n where not exists(
    select 1 from jsonb_each(original->'cases') c
    where c.value->>'id'=n.episode and c.value->'evolutions'=n.notes))
    then raise exception 'rollback_missing_episode'; end if;
  update pdp_private.pdp_census set state=original where id;
  if (select state from pdp_private.pdp_census where id) is distinct from original then
    raise exception 'rollback_roundtrip_failed';
  end if;
  definition:=pg_get_functiondef('public.pdp_commit(uuid,uuid,bigint,uuid,text,jsonb,jsonb,date,text,text,text)'::regprocedure);
  revised:=replace(definition,'<> current_revision+1' || chr(10),
    '<> current_revision+1 or octet_length(p_next::text)>260000' || chr(10));
  if revised=definition then raise exception 'unexpected_commit_version'; end if;
  execute revised;
end $$;
drop view public.pdp_census;
drop function pdp_private.save_snapshot();
drop function pdp_private.with_notes(jsonb);
drop table pdp_private.episode_notes;
alter table pdp_private.pdp_census set schema public;
notify pgrst, 'reload schema';
commit;
