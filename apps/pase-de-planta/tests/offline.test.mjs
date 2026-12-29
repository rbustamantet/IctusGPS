import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import * as m from '../src/model.js';
import * as privacy from '../src/privacy.js';
import { prepareOperation, applyOperation, selectionOperation } from '../src/offline-operations.js';
import { derive, seal, unseal, newLocalKey } from '../src/round-store.js';
import { exchange, snapshot, localChange, deadline, validWindow, hour } from '../src/round-sync.js';

const actor = 'Prueba',
  bed = 'B4UI1',
  nextBed = 'B4UI2';
const admit = (s, bed) =>
  m.change(s, { action: 'admit', bed, case: { diagnosis: 'CONTROL FICTICIO', admission: m.date() } }, actor)
    .next;
const init = () => admit(m.base(), bed);
const command = (s, op) => ({ ...op, bed, caseId: s.cases[bed].id });
const note = (s, text = 'Prueba') =>
  prepareOperation(s, command(s, { action: 'evolve', text, date: m.date(), vigilance: false }), actor);
const change = (s, op) => m.change(s, command(s, op), 'Equipo').next;
test('Browser and Edge use identical validation and merge logic', async () => {
  for (const file of ['model.js', 'offline-operations.js', 'privacy.js'])
    assert.deepEqual(
      await readFile('src/' + file),
      await readFile('supabase/functions/pase-de-planta/' + file),
    );
});
test('Moved admission, reused bed and concurrent notes retain their identity and clinical order', () => {
  const s = init(),
    op = note(s, 'Primera');
  op.at = new Date(Date.now() - 120000).toISOString();
  let shared = change(s, { action: 'evolve', text: 'Posterior', date: m.date(), vigilance: true });
  shared = admit(change(shared, { action: 'move', target: nextBed }), bed);
  const { next } = applyOperation(shared, op, actor),
    moved = next.cases[nextBed];
  assert.equal(next.cases[bed].evolutions.length, 0);
  assert.deepEqual(
    m.orderedEvolutions(moved).map((x) => x.text),
    ['Primera', 'Posterior'],
  );
  assert.equal(moved.evolutions.at(-1).at, op.at);
  assert(moved.evolutions.at(-1).registeredAt > op.at);
  assert(moved.vigilance);
  assert.throws(
    () => applyOperation(admit(change(s, { action: 'discharge' }), bed), op, actor),
    /no está activo/,
  );
});
test('Independent edits merge. Same-field edits and invalid planning changes stop for review', () => {
  const s = init(),
    edit = (patch) => command(s, { action: 'edit', case: { ...s.cases[bed], ...patch } });
  const op = prepareOperation(s, edit({ history: 'Local' }), actor);
  const other = m.change(s, edit({ observations: 'Del equipo', vigilance: true }), actor).next;
  const c = applyOperation(other, op, actor).next.cases[bed];
  assert.equal(c.history, 'Local');
  assert.equal(c.observations, 'Del equipo');
  assert(c.vigilance);
  assert.throws(
    () => applyOperation(m.change(s, edit({ history: 'Distinta' }), actor).next, op, actor),
    /Historia/,
  );
  const flag = prepareOperation(s, edit({ unitExit: true }), actor);
  assert.throws(() => applyOperation(change(s, { action: 'move', target: 'B442.A' }), flag, actor), /Unidad/);
  for (const action of ['admit', 'discharge', 'move', 'transfer', 'restore', 'reset'])
    assert.throws(() => applyOperation(s, { ...op, action }, actor));
  assert.throws(() =>
    applyOperation(s, { ...op, edits: { transfer: { before: null, after: 'managed' } } }, actor),
  );
});
test('New tasks keep their local ID, completed tasks converge and deleted tasks do not return', () => {
  const s = init(),
    add = prepareOperation(
      s,
      command(s, { action: 'task', taskAction: 'add', text: 'Tarea de prueba' }),
      actor,
    );
  const a = applyOperation(s, add, actor).next;
  const toggle = prepareOperation(
    a,
    command(a, { action: 'task', taskAction: 'toggle', taskId: add.id, done: true }),
    actor,
  );
  const b = applyOperation(a, toggle, actor).next;
  assert.equal(applyOperation(b, toggle, actor).next.cases[bed].tasks.length, 1);
  assert.throws(
    () => applyOperation(change(b, { action: 'task', taskAction: 'remove', taskId: add.id }), toggle, actor),
    /tarea/,
  );
});
test('Timeouts, invalid acknowledgments, missing snapshots and changed identities do not empty the queue', async () => {
  const s = init(),
    op = note(s),
    data = { userId: 'owner', queue: [op], review: [] };
  const fresh = { userId: 'owner', census: s, caseIds: [], acceptedAt: new Date().toISOString() };
  const opts = { alive: () => true, validate: () => {}, fetchSnapshot: async () => fresh };
  for (const send of [
    async () => {
      throw new Error('red');
    },
    async () => ({ confirmed: 'other' }),
  ])
    await assert.rejects(exchange(data, { ...opts, send }));
  let count = 0;
  await assert.rejects(
    exchange(data, {
      ...opts,
      send: async () => ({ confirmed: op.id }),
      fetchSnapshot: async () => (++count === 2 ? null : fresh),
    }),
  );
  assert.deepEqual(data.queue, [op]);
  assert.throws(() => snapshot(fresh, 'other', () => {}));
  const review = await exchange(data, {
    ...opts,
    send: async () => {
      throw Object.assign(new Error('Alta'), { response: { data: { code: 'review' } } });
    },
  });
  assert.equal(review.review[0].op.text, op.text);
  assert.equal(review.queue.length, 0);
});
test('A protected shift cannot outlast its privacy acknowledgment or 8 hours', () => {
  const started = Date.now();
  for (const age of [0, 18, 23]) {
    const until = deadline(started, new Date(started - age * hour).toISOString());
    assert.equal(until - started, Math.min(8, 24 - age) * hour);
    assert(validWindow({ started, until }, started));
    assert(!validWindow({ started, until }, until));
    assert(!validWindow({ started, until, blocked: true }, started));
  }
  assert.throws(() => localChange({ started, until: started }, {}), /caducado/);
});
test('Vault reopens with its own passphrase and rejects a different one', async () => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await derive('primera frase temporal', salt),
    wrong = await derive('otra frase temporal', salt);
  const plain = { queue: [{ text: 'Ejemplo de prueba' }] },
    record = await seal(plain, key, salt);
  assert(!key.extractable);
  assert.deepEqual(await unseal(record, key), plain);
  await assert.rejects(unseal(record, wrong));
  assert.notDeepEqual(record.iv, (await seal(plain, key, salt)).iv);
});

test('A new round also needs its local key, and legacy rounds still reopen', async () => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const device = await newLocalKey(), pass = 'Prueba98';
  assert.equal(device.extractable, false);
  const record = await seal({note: 'Prueba'}, await derive(pass, salt, device), salt);
  const local = structuredClone(device);
  assert.deepEqual(await unseal(record, await derive(pass, salt, local)), {note: 'Prueba'});
  await assert.rejects(unseal(record, await derive(pass, salt, await newLocalKey())));
  await assert.rejects(unseal(record, await derive(pass, salt)));
  const old = await seal({ legacy: true }, await derive('otra frase anterior', salt), salt);
  assert.deepEqual(await unseal(old, await derive('otra frase anterior', salt, undefined)), { legacy: true });
});

test('Edge handler + PostgreSQL: receipts, active membership, privacy, selection delta, concurrent edit', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 grant usage on schema auth to service_role;`);
  const files = (await readdir('supabase/migrations')).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) await db.exec(await readFile('supabase/migrations/' + f, 'utf8'));
  const id = crypto.randomUUID(),
    session = crypto.randomUUID(),
    email = 'prueba@example.invalid';
  await db.query('insert into auth.users values($1,$2,now())', [id, email]);
  await db.query("insert into pdp_members(email,role) values($1,'staff')", [email]);
  await db.query('insert into pdp_privacy(user_id,session_id,version) values($1,$2,$3)', [
    id,
    session,
    privacy.PRIVACY_NOTICE_VERSION,
  ]);
  const s = admit(init(), nextBed),
    a = s.cases[bed].id,
    b = s.cases[nextBed].id;
  await db.query('update pdp_census set state=$1,revision=$2', [JSON.stringify(s), s.revision]);
  await db.exec('set role authenticated');
  await assert.rejects(
    db.query("select public.pdp_offline_selection($1,$2,$3,'x','[]','[]')", [
      id,
      session,
      crypto.randomUUID(),
    ]),
    /permission denied/,
  );
  await db.exec('set role service_role');
  // Hosted Supabase does not grant service_role direct reads of the Auth table.
  await assert.rejects(db.query('select id from auth.users limit 1'), /permission denied/);
  await db.query('select public.pdp_save_selection($1,$2)', [id, JSON.stringify([b])]);
  let enabled = false;
  const admin = {
    auth: { getUser: async () => ({ data: { user: { id, email, email_confirmed_at: '2026-01-01' } } }) },
    async rpc(fn, args) {
      const params = Object.values(args).map((v) => (v && typeof v === 'object' ? JSON.stringify(v) : v));
      const fields = Object.keys(args)
        .map((k, i) => k + '=> $' + (i + 1))
        .join(',');
      const data = (await db.query('select public.' + fn + '(' + fields + ') as value', params)).rows[0]
        .value;
      return { data };
    },
    from(table) {
      const clauses = [],
        params = [];
      function add(k, op, v) {
        params.push(v);
        clauses.push(k + op + '$' + params.length);
        return q;
      }
      const q = {
        select: () => q,
        eq: (k, v) => add(k, '=', v),
        gt: (k, v) => add(k, '>', v),
        is: (k) => {
          clauses.push(k + ' is null');
          return q;
        },
        single: async () => ({
          data: (await db.query('select * from public.' + table + ' where ' + clauses.join(' and '), params))
            .rows[0],
        }),
      };
      q.maybeSingle = q.single;
      return q;
    },
  };
  let projectUrl = 'https://example.invalid';
  const ctx = vm.createContext({
    ...m,
    ...privacy,
    applyOperation,
    createClient: () => admin,
    Deno: { env: { get: (k) => (k === 'PDP_OFFLINE_ENABLED' ? enabled?.toString() : k === 'SUPABASE_URL' ? projectUrl : undefined) }, serve: () => {} },
    Request,
    Response,
    TextEncoder,
    crypto: globalThis.crypto,
    console,
  });
  const src = (await readFile('supabase/functions/pase-de-planta/index.ts', 'utf8'))
    .replace(/^import[\s\S]*?;\n/gm, '')
    .replace('export async function handle', 'async function handle');
  vm.runInContext(stripTypeScriptTypes(src, { mode: 'transform' }), ctx);
  const handle = vm.runInContext('handle', ctx);
  const call = async (operation, userId = id) => {
    const response = await handle(
      new Request('https://example.invalid', {
        method: 'POST',
        headers: { Authorization: 'Bearer fake' },
        body: JSON.stringify({
          method: operation ? 'POST' : 'GET',
          path: '/api/offline',
          body: { privacySession: session, userId, operation },
        }),
      }),
    );
    return { status: response.status, data: await response.json() };
  };
  assert.equal((await call()).status, 403);
  enabled = undefined;
  assert.equal((await call()).status, 403);
  projectUrl = 'https://aelzxsdmzkylebvowilp.supabase.co';
  assert.equal((await call()).data.userId, id);
  enabled = false;
  assert.equal((await call()).status, 403);
  enabled = true;
  assert.equal((await call()).data.userId, id);
  const op = note(s);
  assert.equal((await call(op, 'other')).status, 403);
  assert.deepEqual((await call(op)).data, { confirmed: op.id });
  assert.deepEqual((await call(op)).data, { confirmed: op.id });
  assert.equal((await call({ ...op, text: 'Otra' })).status, 409);
  assert.equal((await call()).data.census.cases[bed].evolutions.length, 1);
  const select = selectionOperation([], [a]);
  assert.equal((await call(select)).data.confirmed, select.id);
  assert.deepEqual((await call()).data.caseIds.sort(), [a, b].sort());
  assert.equal((await call(select)).data.confirmed, select.id);
  assert.equal((await db.query('select * from pdp_receipts')).rows.length, 2);
  assert.equal((await db.query('select * from pdp_audit')).rows.length, 1);
  let projection = (await call()).data.census;
  async function submitTwice(input) {
    const operation = prepareOperation(projection,command(projection,input),actor);
    projection = applyOperation(projection,operation,actor,Date.now(),true).next;
    for (let n=0; n<2; n++) assert.equal((await call(operation)).data.confirmed,operation.id);
    return operation.id;
  }
  for (const stage of ['assessment','accepted','managed'])
    await submitTwice({action:'transfer',stage,destinationCode:'rehab'});
  for (const completed of [false,true]) {
    const taskId=await submitTwice({action:'task',taskAction:'add',text:'Pendiente de ensayo'});
    if (completed) await submitTwice({action:'task',taskAction:'toggle',taskId,done:true});
    await submitTwice({action:'task',taskAction:'remove',taskId});
  }
  const confirmed=(await call()).data.census.cases[bed];
  assert.equal(confirmed.tasks.length,0);
  assert.equal(confirmed.transfer,'managed');
  assert.equal(confirmed.transferEvents.length,3);
  assert.equal((await db.query('select * from pdp_receipts')).rows.length,10);
  await db.exec('update pdp_privacy set ended_at=now()');
  assert.equal((await call()).status, 403);
  await db.exec('update pdp_privacy set ended_at=null;update pdp_members set active=false');
  assert.equal((await call(op)).status, 403);
});

test('Removing open or completed tasks uses the original version and follows the admission', () => {
  const created = change(init(), { action: 'task', taskAction: 'add', text: 'Pendiente' });
  const taskId = created.cases[bed].tasks[0].id;
  for (const done of [false, true]) {
    const s = done ? change(created, {action:'task', taskAction:'toggle', taskId, done}) : created;
    const op = prepareOperation(s, command(s, {action:'task', taskAction:'remove', taskId}), actor);
    const moved = change(s, {action:'move',target:nextBed});
    assert.equal(applyOperation(moved,op,actor).next.cases[nextBed].tasks.length,0);
    const concurrent = change(s, {action:'task', taskAction:'toggle', taskId, done:!done});
    assert.throws(() => applyOperation(concurrent,op,actor), /equipo/);
    assert.throws(() => applyOperation(s,{...op,stamp:'different'},actor), /equipo/);
    assert.throws(() => applyOperation(s,{...op,text:'Otra'},actor), /equipo/);
    assert.throws(() => applyOperation(change(s,{action:'discharge'}),op,actor), /activo/);
  }
});

test('Queued transfer milestones keep their time and identity, with competing transfers held for review', () => {
  const s = init();
  let projected = s, remote = change(s,{action:'move',target:nextBed});
  for (const [stage, destinationCode] of [['assessment','rehab'],['accepted','rehab'],
    ['destination','other'],['managed','other'],['declined','other'],['assessment','axarquia']]) {
    const msg = {action:'transfer',stage,destinationCode,destinationOther:'Centro ficticio'};
    const op = prepareOperation(projected,command(projected,msg),actor);
    const other = change(projected,{action:'transfer',stage:'assessment',destinationCode:'antequera'});
    assert.throws(() => applyOperation(other, op, actor),/equipo/);
    const invalidDestination = destinationCode === 'other' ? '' : 'Otra';
    assert.throws(() => applyOperation(projected,{...op,destination:invalidDestination},actor), /destino/);
    projected = applyOperation(projected,op,actor,Date.now(),true).next;
    remote = applyOperation(remote,op,actor,Date.now()+86400000).next;
    const event=remote.cases[nextBed].transferEvents.at(-1);
    assert.equal(event.stage,stage);
    assert.equal(event.id,op.id);
    assert.equal(event.at,op.at);
    assert.equal(event.date,m.date());
    assert.equal(remote.cases[nextBed].transferEvents.length,projected.cases[bed].transferEvents.length);
    assert.throws(()=>applyOperation(remote,op,actor), /equipo/);
  }
  assert.equal(remote.cases[nextBed].destinationCode,'axarquia');
});
