-- One designated account. Production has a single confirmed active owner.
-- On a fresh install with no owner yet, explicitly provision the binding after signup.
create table pdp_private.note_custodian (
  singleton boolean primary key default true check(singleton),
  user_id uuid not null unique
);
insert into pdp_private.note_custodian(user_id)
  select u.id from public.pdp_members m join auth.users u on lower(u.email)=m.email
  where m.active and m.role='owner' and u.email_confirmed_at is not null;

create table pdp_private.note_trash (
  episode uuid not null, note_id uuid not null, note jsonb not null,
  slot integer not null check(slot>=0), bed text not null,
  removed_at timestamptz not null default now(), removed_by uuid not null,
  primary key(episode,note_id), unique(episode,slot)
);
alter table pdp_private.note_custodian enable row level security;
alter table pdp_private.note_trash enable row level security;
revoke all on pdp_private.note_custodian, pdp_private.note_trash from public, anon, authenticated, service_role;
alter table public.pdp_audit add column evolution_id uuid;

-- The existing whole-registry reset must also clear the private bin.
create function pdp_private.clear_note_trash() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from pdp_private.note_trash;
  return new;
end $$;
revoke all on function pdp_private.clear_note_trash() from public,anon,authenticated;
create trigger clear_note_trash after insert on public.pdp_audit for each row
when (new.action in ('resetAdmissions','resetMap')) execute function pdp_private.clear_note_trash();

create function public.pdp_note_bin(p_actor uuid, p_op text, p_session uuid default null,
  p_expected bigint default null, p_request uuid default null, p_fingerprint text default null,
  p_episode uuid default null, p_note uuid default null, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
<<bin>>
declare
  allowed boolean; current_rev bigint; body jsonb; bed_key text; notes jsonb; item jsonb;
  archived boolean; pos integer; original_slot integer; hole integer; rows_json jsonb;
  receipt public.pdp_receipts%rowtype;
  stamp text:=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  allowed:=exists(select 1 from pdp_private.note_custodian where user_id=p_actor)
    and (pdp_private.member_identity(p_actor,null)->>'role') is not distinct from 'owner';
  if p_op='access' then return to_jsonb(allowed); end if;
  if allowed is not true or not exists(select 1 from public.pdp_privacy where user_id=p_actor
    and session_id=p_session and ended_at is null and accepted_at>now()-interval '24 hours'
    and version='pase-privacidad-2026-12-25-v2' for share)
    then raise exception 'not_authorized' using errcode='42501'; end if;

  if p_op='list' then
    if p_offset is null or p_offset<0 then raise exception 'invalid_offset'; end if;
    select coalesce(jsonb_agg(x.entry order by x.removed_at desc,x.note_id),'[]') into rows_json
      from (select t.removed_at,t.note_id,jsonb_build_object('caseId',t.episode,'bed',t.bed,
        'note',t.note,'deletedAt',t.removed_at,'archived',a.id is not null,
        'currentBed',coalesce(active.key,a.record->>'bed')) entry
        from pdp_private.note_trash t cross join pdp_private.pdp_census c
        left join lateral jsonb_each(c.state->'cases') active on active.value->>'id'=t.episode::text
        left join public.pdp_archive a on a.id=t.episode
        where c.id order by t.removed_at desc,t.note_id offset p_offset limit 21) x;
    return jsonb_build_object('items',rows_json - 20,'more',jsonb_array_length(rows_json)>20);
  end if;
  if p_op is null or p_op not in ('trashEvolution','restoreEvolution') or p_episode is null
    or p_note is null or p_request is null or p_fingerprint is null then raise exception 'bad_request'; end if;

  select state,revision into strict body,current_rev from pdp_private.pdp_census where id for update;
  select * into receipt from public.pdp_receipts where id=p_request;
  if found then
    if receipt.user_id is distinct from p_actor or receipt.fingerprint is distinct from p_fingerprint then
      raise exception 'duplicate_request' using errcode='40001'; end if;
    return (select state from public.pdp_census where id);
  end if;
  if current_rev is distinct from p_expected then raise exception 'revision_conflict' using errcode='40001'; end if;
  select key into bed_key from jsonb_each(body->'cases') where value->>'id'=p_episode::text;
  archived:=bed_key is null;
  if archived then
    select record->>'bed',record->'evolutions' into bed_key,notes from public.pdp_archive
      where id=p_episode and record->>'id'=p_episode::text for update;
  else
    select n.notes into notes from pdp_private.episode_notes n where n.episode=p_episode::text for update;
  end if;
  if bed_key is null or jsonb_typeof(notes) is distinct from 'array' then
    raise exception 'missing_episode' using errcode='40001'; end if;
  if p_op='trashEvolution' then
    select value,ordinality::int-1 into item,pos from jsonb_array_elements(notes) with ordinality
      where value->>'id'=p_note::text;
    if item is null or exists(select 1 from pdp_private.note_trash where episode=p_episode and note_id=p_note)
      then raise exception 'missing_note' using errcode='40001'; end if;
    -- Track position in the complete sequence, including notes currently in the bin.
    original_slot:=pos;
    for hole in select slot from pdp_private.note_trash where episode=p_episode order by slot loop
      exit when hole>original_slot;
      original_slot:=original_slot+1;
    end loop;
    insert into pdp_private.note_trash(episode,note_id,note,slot,bed,removed_by)
      values(p_episode,p_note,item,original_slot,bed_key,p_actor);
    notes:=notes - pos;
  else
    delete from pdp_private.note_trash where episode=p_episode and note_id=p_note returning note,slot into item,original_slot;
    if item is null or exists(select 1 from jsonb_array_elements(notes) where value->>'id'=p_note::text)
      then raise exception 'cannot_restore' using errcode='40001'; end if;
    select original_slot-count(*)::int into pos from pdp_private.note_trash where episode=p_episode and slot<original_slot;
    if pos<0 or pos>jsonb_array_length(notes) then raise exception 'slot_conflict' using errcode='40001'; end if;
    notes:=jsonb_insert(notes,array[pos::text],item);
  end if;
  if archived then
    update public.pdp_archive set record=jsonb_set(record,'{evolutions}',notes) where id=p_episode;
  else
    update pdp_private.episode_notes set notes=bin.notes where episode=p_episode::text;
    body:=jsonb_set(body,array['cases',bed_key,'updatedAt'],to_jsonb(stamp));
  end if;
  update pdp_private.pdp_census set revision=current_rev+1,
    state=jsonb_set(jsonb_set(body,'{revision}',to_jsonb(current_rev+1)),'{updatedAt}',to_jsonb(stamp)) where id;
  insert into public.pdp_receipts(id,user_id,fingerprint) values(p_request,p_actor,p_fingerprint);
  insert into public.pdp_audit(id,actor_id,action,bed,case_id,evolution_id)
    values(p_request,p_actor,p_op,bed_key,p_episode::text,p_note);
  return (select state from public.pdp_census where id);
end $$;
revoke all on function public.pdp_note_bin(uuid,text,uuid,bigint,uuid,text,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.pdp_note_bin(uuid,text,uuid,bigint,uuid,text,uuid,uuid,integer) to service_role;
