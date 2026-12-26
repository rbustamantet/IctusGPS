-- A personal selection contains admission IDs, never reservations for a bed.
-- Lock in the same order as saves and discharges during the one-time conversion.
lock table public.pdp_census in share mode;
lock table public.pdp_preferences in share row exclusive mode;
update public.pdp_preferences p
set selected = coalesce((
  select jsonb_agg(c.state->'cases'->b.bed->>'id' order by b.ord)
  from jsonb_array_elements_text(p.selected) with ordinality b(bed,ord)
  where c.state->'cases'->b.bed->>'id' is not null
), '[]'::jsonb)
from public.pdp_census c where c.id;
comment on column public.pdp_preferences.selected is 'Active admission IDs for Mis pacientes';

-- A single snapshot also detects a discharge followed by a restore between polls.
create function public.pdp_my_census(p_actor uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('census', c.state, 'caseIds', coalesce(p.selected,'[]'::jsonb))
  from public.pdp_census c left join public.pdp_preferences p on p.user_id=p_actor
  where c.id;
$$;

-- Serialize with census changes so a stale browser cannot re-add a discharged case.
create function public.pdp_save_selection(p_actor uuid, p_ids jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare active_cases jsonb;
begin
  select state->'cases' into strict active_cases from public.pdp_census where id for share;
  if jsonb_typeof(p_ids) is distinct from 'array' or jsonb_array_length(p_ids)>150 then
    raise exception 'invalid_selection' using errcode='22023';
  end if;
  if exists (
    select value from jsonb_array_elements(p_ids)
    except select value->'id' from jsonb_each(active_cases)
  ) then
    raise exception 'inactive_admission' using errcode='40001';
  end if;
  insert into public.pdp_preferences(user_id,selected) values(p_actor,p_ids)
    on conflict(user_id) do update set selected=excluded.selected;
end;
$$;

-- Covers changes by any professional or connector, including a full registry reset.
create function public.pdp_prune_selection() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare departed text[];
begin
  departed := array(
    select value->>'id' from jsonb_each(old.state->'cases')
    except select value->>'id' from jsonb_each(new.state->'cases')
  );
  if cardinality(departed)>0 then
    update public.pdp_preferences set selected=selected-departed where selected ?| departed;
  end if;
  return new;
end;
$$;
create trigger pdp_prune_selection after update of state on public.pdp_census
  for each row execute function public.pdp_prune_selection();

revoke all on function public.pdp_my_census(uuid), public.pdp_save_selection(uuid,jsonb),
  public.pdp_prune_selection() from public, anon, authenticated;
grant execute on function public.pdp_my_census(uuid), public.pdp_save_selection(uuid,jsonb)
  to service_role;
