import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { base, change, date, caseTasks, summary, restoreCase } from '../src/model.js';
import { pendingText, briefSummary } from '../src/pase-tools.js';
import { makeSummaryReport } from '../src/report-model.js';
import { reportDefinition } from '../src/pdf-definition.js';

const patient = () => change(base(), { action: 'admit', bed: 'B4UI1', case: {
  diagnosis: 'EJEMPLO FICTICIO', admission: date(), history: 'Historia sin cambios',
} }, 'Prueba').next.cases.B4UI1;

test('legacy checklist preserves conditional wording, completed matches and long text without mutating its source', () => {
  const c = { ...patient(), focus: 'RM pendiente\r\n\nSi mejora; valorar salida.\nRM pendiente',
    tasks: [{ id: 'existing', text: 'RM pendiente', done: true }] };
  const before = structuredClone(c), tasks = caseTasks(c);
  assert.deepEqual(tasks.map(t => [t.text, t.done]), [
    ['RM pendiente', true], ['Si mejora; valorar salida.', false],
  ]);
  assert.deepEqual(c, before);
  assert.deepEqual(caseTasks({ ...c, tasks, focus: '' }), tasks);
  for (const text of [summary(c), pendingText(c), briefSummary(c), makeSummaryReport([c]).cases[0].focus,
    JSON.stringify(reportDefinition({ kind: 'summary' }, { cases: {} }, [c]).content)]) {
    assert.ok(text.includes('Si mejora; valorar salida.'));
    assert.ok(!text.includes('RM pendiente'));
  }
  const full = Array.from({ length: 31 }, (_, i) => 'Tarea ' + i).join('\n');
  assert.equal(caseTasks({ ...c, focus: full, tasks: [] })[0].text, full);
  const long = 'Contenido clínico condicionado. '.repeat(100);
  assert.equal(caseTasks({ ...c, focus: long, tasks: [] })[0].text, long.trim());
  const empty = { ...c, focus: '', tasks: [{ id: 'done', text: 'Resuelto', done: true }] };
  assert.equal(pendingText(empty), 'Sin tareas pendientes.');
});

test('legacy items can be completed through the normal guarded write and survive edit, move, discharge and recovery', () => {
  const c = { ...patient(), focus: 'Revisar prueba\nValorar deglución', tasks: [] };
  const s = { ...base(), cases: { B4UI1: c } }, original = structuredClone(s);
  const task = caseTasks(c)[0];
  const done = change(s, { action: 'task', taskAction: 'toggle', taskId: task.id,
    done: true, bed: c.bed, caseId: c.id }, 'Prueba').next;
  assert.deepEqual(s, original);
  assert.equal(done.cases.B4UI1.focus, '');
  assert.equal(done.cases.B4UI1.tasks[0].done, true);
  assert.throws(() => change(s, { action: 'task', taskAction: 'toggle', taskId: task.id,
    done: true, bed: c.bed, caseId: 'stale' }, 'Prueba'), /cambiado/);
  const edited = change(done, { action: 'edit', bed: c.bed, caseId: c.id,
    case: { ...done.cases.B4UI1, focus: undefined } }, 'Prueba').next;
  assert.deepEqual(edited.cases.B4UI1.tasks, done.cases.B4UI1.tasks);
  const moved = change(edited, { action: 'move', bed: c.bed, caseId: c.id, target: 'B442.A' }, 'Prueba').next;
  const discharged = change(moved, { action: 'discharge', bed: 'B442.A', caseId: c.id }, 'Prueba');
  const restored = restoreCase(discharged.next, discharged.archive, c.bed, 'Prueba').next.cases.B4UI1;
  assert.deepEqual(restored.tasks, done.cases.B4UI1.tasks);
  assert.equal(restored.history, c.history);
});

test('database conversion is atomic, repeatable and preserves census, archive and existing resolved tasks', async () => {
  const db = new PGlite();
  try {
    await db.exec('create table pdp_census(id boolean primary key,state jsonb,revision bigint); create table pdp_archive(id uuid primary key,record jsonb);');
    const fixtures = [
      { ...patient(), bed: 'B4UI1', focus: 'Revisar prueba\r\nDecidir según resultado; no antes.',
        tasks: [{ id: 'legacy-focus-0', text: 'Revisar prueba', done: true, updatedBy: 'Prueba' }] },
      { ...patient(), bed: 'B442.A', focus: 'Nueva tarea',
        tasks: [{ id: 'legacy-focus-0', text: 'Otra tarea', done: false }] },
      { ...patient(), bed: 'B443.A', focus: Array.from({ length: 31 }, (_, i) => 'Texto ' + i).join('\n'), tasks: [] },
    ];
    const state = { ...base(), revision: 15, cases: Object.fromEntries(fixtures.map(c => [c.bed, c])) };
    const archived = { ...patient(), focus: 'Pendiente del archivo', dischargedAt: '2026-12-25T10:00:00Z' };
    await db.query('insert into pdp_census values(true,$1,15)', [JSON.stringify(state)]);
    await db.query('insert into pdp_archive values($1,$2)', [archived.id, JSON.stringify(archived)]);
    const sql = await readFile('scripts/migrate-pending-tasks.sql', 'utf8');
    await db.exec(sql);
    const row = (await db.query('select * from pdp_census')).rows[0];
    assert.equal(Number(row.revision), 16);
    assert.equal(row.state.revision, 16);
    for (const original of fixtures) {
      const actual = row.state.cases[original.bed];
      assert.equal(actual.focus, '');
      assert.deepEqual(actual.tasks, caseTasks(original));
      assert.equal(actual.id, original.id);
      assert.equal(actual.history, original.history);
      assert.deepEqual(actual.evolutions, original.evolutions);
    }
    const savedArchive = (await db.query('select record from pdp_archive')).rows[0].record;
    assert.deepEqual(savedArchive.tasks, caseTasks(archived));
    assert.equal(savedArchive.dischargedAt, archived.dischargedAt);
    await db.exec(sql);
    assert.deepEqual((await db.query('select * from pdp_census')).rows[0], row);
    const huge = { ...row.state, cases: { B4UI1: { ...fixtures[0], history: 'x'.repeat(270000) } } };
    await db.query('update pdp_census set state=$1', [JSON.stringify(huge)]);
    await assert.rejects(db.exec(sql), /migration_storage_limit/);
    await db.exec('rollback');
    assert.deepEqual((await db.query('select state from pdp_census')).rows[0].state, huge);
  } finally { await db.close(); }
});
