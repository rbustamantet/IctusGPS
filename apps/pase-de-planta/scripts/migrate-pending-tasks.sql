-- One atomic, repeatable data conversion; no schema or access changes.
-- Lock the census first, matching the application commit/restore lock order.
begin;
do $$
declare
  current_state jsonb;
  current_revision bigint;
  next_cases jsonb;
  item record;
  patient jsonb;
  tasks jsonb;
  focus text;
  lines text[];
  task_text text;
  task_id text;
  line_index integer;
  changed boolean := false;
begin
  select state, revision into current_state, current_revision
    from public.pdp_census where id for update;
  if current_state is null then raise exception 'missing_census'; end if;
  if (current_state->>'revision')::bigint <> current_revision then
    raise exception 'revision_mismatch';
  end if;
  perform 1 from public.pdp_archive for update;
  next_cases := current_state->'cases';
  for item in
    select 'active' as kind, key as record_key, value as record
      from jsonb_each(current_state->'cases')
    union all
    select 'archive', id::text, record from public.pdp_archive
  loop
    patient := item.record;
    focus := btrim(coalesce(patient->>'focus', ''), E' \t\r\n\f');
    if focus = '' then continue; end if;
    tasks := case when jsonb_typeof(patient->'tasks') = 'array'
      then patient->'tasks' else '[]'::jsonb end;
    select array_agg(value order by ordinal) into lines from (
      select btrim(value, E' \t\r\n\f') as value, ordinal
        from unnest(regexp_split_to_array(focus, E'\r?\n')) with ordinality as split(value, ordinal)
    ) trimmed where value <> '';
    if coalesce(cardinality(lines), 0) + jsonb_array_length(tasks) > 30 then
      lines := array[focus];
    end if;
    line_index := 0;
    foreach task_text in array coalesce(lines, array[]::text[]) loop
      if not exists (select 1 from jsonb_array_elements(tasks) task
        where btrim(task->>'text', E' \t\r\n\f') = task_text) then
        task_id := 'legacy-focus-' || line_index;
        while exists (select 1 from jsonb_array_elements(tasks) task where task->>'id' = task_id) loop
          task_id := task_id || '-copy';
        end loop;
        tasks := tasks || jsonb_build_array(jsonb_build_object('id', task_id, 'text', task_text, 'done', false));
      end if;
      line_index := line_index + 1;
    end loop;
    patient := patient || jsonb_build_object('focus', '', 'tasks', tasks);
    if item.kind = 'active' then
      next_cases := jsonb_set(next_cases, array[item.record_key], patient);
    else
      update public.pdp_archive set record = patient where id = item.record_key::uuid;
    end if;
    changed := true;
  end loop;
  if changed then
    current_state := current_state || jsonb_build_object('cases', next_cases,
      'revision', current_revision + 1,
      'updatedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
    if octet_length(current_state::text) > 260000 then raise exception 'migration_storage_limit'; end if;
    update public.pdp_census set state = current_state, revision = current_revision + 1 where id;
  end if;
end $$;
commit;
