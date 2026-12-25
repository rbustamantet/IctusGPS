import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { base, clockTime, date } from '../src/model.js';
import { civilInstant, readOperation, writeOperation } from '../supabase/functions/pase-de-planta-mcp/operations.js';

const fictional = { cama: 'B4UI1', sexo: 'mujer', edad: 60, diagnostico: 'síndrome atáxico ficticio',
  cargo: 'ictus', historia: 'Caso ficticio para prueba de conexión.', anonimizado: true, confirmado: true, revision_esperada: 0 };

test('connector uses the web model, preserves notes, rejects wrong case and stale revisions', () => {
  const first = writeOperation('registrar_ingreso', { ...fictional, fecha_ingreso: '2026-01-01',
    evoluciones: [{ fecha: '2026-01-02', hora: '08:35', texto: 'Evolución ficticia.' }] }, base(), 'Prueba');
  const c = first.next.cases.B4UI1;
  assert.equal(first.next.revision, 1);
  assert.equal(c.diagnosis, 'SÍNDROME ATÁXICO FICTICIO');
  assert.equal(clockTime(c.evolutions[0].at), '08:35');
  const args = { cama: 'B4UI1', caso_id: c.id, texto: 'Segunda evolución ficticia.', fecha: '2026-01-03', hora: '19:42',
    confirmado: true, anonimizado: true, revision_esperada: 1 };
  const second = writeOperation('registrar_evolucion', args, first.next, 'Prueba');
  assert.equal(second.next.cases.B4UI1.evolutions.length, 2);
  assert.deepEqual(second.next.cases.B4UI1.evolutions[0], c.evolutions[0]);
  assert.equal(clockTime(second.next.cases.B4UI1.evolutions[1].at), '19:42');
  assert.throws(() => writeOperation('registrar_evolucion', { ...args, revision_esperada: 0 }, first.next, 'Prueba'), /mapa ha cambiado/);
  assert.throws(() => writeOperation('registrar_evolucion', { ...args, caso_id: 'other' }, first.next, 'Prueba'), /paciente.*cambiado/);
  assert.throws(() => writeOperation('registrar_ingreso', { ...fictional, revision_esperada: 1 }, first.next, 'Prueba'), /Cama ocupada/);
  for (const changes of [{ confirmado: false }, { anonimizado: false }, { historia: 'DNI: 12345678X' }, { cama: 'B4UI8' }])
    assert.throws(() => writeOperation('registrar_ingreso', { ...fictional, ...changes }, base(), 'Prueba'));
  const extra = writeOperation('registrar_ingreso', { ...fictional, cama: 'URPA.1', crear_cama: true }, base(), 'Prueba');
  assert.equal(extra.next.revision, 1);
  assert.ok(extra.next.extra.includes('URPA.1'));
  assert.equal(readOperation('listar_camas', {}, extra.next).camas.find(b => b.cama === 'URPA.1').zona, 'urpa');
  assert.throws(() => writeOperation('registrar_ingreso', { ...fictional, cama: 'URPA.1' }, base(), 'Prueba'), /Confirma su creación/);
});

test('clinical reads require anonymization and exclude private observations', () => {
  const { next } = writeOperation('registrar_ingreso', { ...fictional, observaciones: 'Nota privada de prueba.' }, base(), 'Prueba');
  assert.throws(() => readOperation('obtener_casos_para_resumen', {}, next), /anónimos/);
  const cases = readOperation('obtener_casos_para_resumen', { anonimizado: true }, next);
  assert.equal(cases.aplicacion, 'Pase de Planta');
  assert.equal(cases.casos[0].fecha_ingreso, date());
  assert.ok(!JSON.stringify(cases).includes('Nota privada'));
  const listed = readOperation('listar_camas', {}, next);
  assert.ok(!JSON.stringify(listed).includes(fictional.historia));
  assert.ok(listed.camas.find(c => c.cama === 'B4UI1').caso_id);
  for (const [day, hour] of [['2026-01-02', '23:50'], ['2026-07-02', '01:05']])
    assert.equal(clockTime(civilInstant(day, hour)), hour);
  assert.throws(() => civilInstant('2026-03-29', '02:30'), /no existe/);
});

test('connector reads checklist tasks without source metadata and preserves them when adding a note', () => {
  const { next } = writeOperation('registrar_ingreso', { ...fictional, pendientes:'Disfagia en seguimiento.' }, base(), 'Prueba');
  const c=next.cases.B4UI1;
  c.tasks=[
    {id:crypto.randomUUID(),text:'Comprobar prueba ficticia.',done:false,sourceFocus:'Texto de procedencia interno.',migrationId:'test'},
    {id:crypto.randomUUID(),text:'Gestión ficticia resuelta.',done:true}
  ];
  const before=structuredClone(c.tasks);
  const report=readOperation('obtener_casos_para_resumen',{anonimizado:true,cama:'B4UI1'},next).casos[0];
  assert.equal(report.contexto_asistencial,'Disfagia en seguimiento.');
  assert.equal(report.pendientes,'Disfagia en seguimiento.\n\nPendientes con casillas:\n- Comprobar prueba ficticia.');
  assert.deepEqual(report.pendientes_casillas,c.tasks.map(t=>({id:t.id,texto:t.text,resuelto:t.done})));
  assert.ok(!JSON.stringify(report).includes('Texto de procedencia interno'));
  assert.ok(!report.pendientes.includes('Gestión ficticia resuelta'));
  assert.deepEqual(c.tasks,before);
  const changed=writeOperation('registrar_evolucion',{anonimizado:true,confirmado:true,revision_esperada:next.revision,
    cama:'B4UI1',caso_id:c.id,texto:'Nota ficticia posterior.'},next,'Prueba');
  assert.deepEqual(changed.next.cases.B4UI1.tasks,before);
  c.tasks[0].text='DNI: 12345678X';
  assert.throws(()=>readOperation('obtener_casos_para_resumen',{anonimizado:true},next),/identificador/);
});

test('connector credential, membership, acknowledgment, atomic commits and idempotency in PostgreSQL', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; grant usage on schema auth to service_role;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
      grant select on auth.users to service_role;`);
    for (const file of (await readdir('supabase/migrations')).filter(f => f.endsWith('.sql')).sort())
      await db.exec(await readFile('supabase/migrations/' + file, 'utf8'));
    await db.exec('revoke select on auth.users from service_role');
    const actor = '10000000-0000-4000-8000-000000000001';
    const hash = 'a'.repeat(64), request = '20000000-0000-4000-8000-000000000001';
    await db.query(`insert into auth.users values($1,'owner@example.org',now());`, [actor]);
    await db.exec(`insert into pdp_members(email,name,role) values('owner@example.org','Prueba','owner');`);
    await db.query(`insert into pdp_connectors(id,token_hash,email) values('test',$1,'owner@example.org')`, [hash]);
    const identity = (token = hash, email = 'owner@example.org') => db.query('select pdp_connector_identity($1,$2,$3) identity', [token, 'site-user', email]);
    await db.exec('set role service_role');
    await assert.rejects(db.query('select * from auth.users'), /permission denied/);
    assert.equal((await identity()).rows[0].identity.user_id, actor);
    await assert.rejects(identity('b'.repeat(64)), /connector_not_authorized/);
    await assert.rejects(identity(hash, 'stranger@example.org'), /connector_not_authorized/);
    const operation = writeOperation('registrar_ingreso', fictional, base(), 'Prueba');
    const params = [hash, 'site-user', 'owner@example.org', 0, request, 'operation-hash', JSON.stringify(operation.next),
      operation.admission, 'admit', 'B4UI1', operation.caseId, true, true, 'pase-privacidad-2026-12-25-v2'];
    const commit = p => db.query('select pdp_connector_commit($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) state', p);
    await assert.rejects(commit(params.map((v, i) => i === 12 ? false : v)), /privacy_required/);
    assert.equal((await commit(params)).rows[0].state.revision, 1);
    assert.equal((await commit(params)).rows[0].state.revision, 1);
    assert.equal((await db.query('select total from pdp_daily')).rows[0].total, 1);
    assert.equal((await db.query('select count(*)::int n from pdp_audit')).rows[0].n, 1);
    assert.equal((await db.query('select count(*)::int n from pdp_privacy where ended_at is null')).rows[0].n, 0);
    const other = params.map((v, i) => i === 4 ? '20000000-0000-4000-8000-000000000002' : v);
    await assert.rejects(commit(other), /revision_conflict/);
    await assert.rejects(commit(other.map((v, i) => i === 8 ? 'resetMap' : v)), /connector_action_denied/);
    await db.exec(`update pdp_members set active=false where email='owner@example.org'`);
    await assert.rejects(identity(), /connector_not_authorized/);
    await assert.rejects(commit(params), /connector_not_authorized/);
    await db.exec(`update pdp_members set active=true where email='owner@example.org'; update pdp_connectors set active=false;`);
    await assert.rejects(identity(), /connector_not_authorized/);
    await db.exec('reset role');
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(db.query('select * from pdp_connectors'), /permission denied/);
      await assert.rejects(identity(), /permission denied/);
      await assert.rejects(db.query('select pdp_private.member_identity(null,null)'), /permission denied/);
      await assert.rejects(commit(params), /permission denied/);
      await db.exec('reset role');
    }
  } finally { await db.close(); }
});
