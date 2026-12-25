import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { readFile } from 'node:fs/promises';
import * as operations from '../supabase/functions/pase-de-planta-mcp/operations.js';
import { PRIVACY_NOTICE_VERSION } from '../src/privacy.js';
import { base } from '../src/model.js';

test('Edge connector authorizes before reading and replays receipts without duplicating writes', async () => {
  let current = base(), permitted = true, commits = 0;
  const reads = [], receipts = new Map(), actor = '10000000-0000-4000-8000-000000000001';
  const admin = {
    from(table) {
      reads.push(table); let id;
      const chain = { select() { return chain; }, eq(key, value) { if (key === 'id') id = value; return chain; },
        async single() { return { data: { state: current } }; },
        async maybeSingle() { return { data: receipts.get(id) || null }; } };
      return chain;
    },
    async rpc(name, args) {
      if (!permitted) return { error: { code: '42501' } };
      if (name === 'pdp_connector_identity') return { data: { user_id: actor, name: 'Prueba' } };
      assert.equal(name, 'pdp_connector_commit');
      assert.equal(args.p_notice, PRIVACY_NOTICE_VERSION);
      assert.equal(args.p_anonymized, true); assert.equal(args.p_confirmed, true);
      assert.equal(args.p_expected, current.revision);
      receipts.set(args.p_request, { user_id: actor, fingerprint: args.p_fingerprint });
      commits++; current = args.p_next; return { data: current };
    },
  };
  const ctx = vm.createContext({ ...operations, PRIVACY_NOTICE_VERSION, createClient: () => admin,
    Deno: { env: { get: () => 'server-only' }, serve() {} }, Request, Response, TextEncoder, crypto: globalThis.crypto });
  const source = (await readFile('supabase/functions/pase-de-planta-mcp/index.ts', 'utf8'))
    .replace(/^import[\s\S]*?;\n/gm, '').replace('export async function handle', 'async function handle');
  vm.runInContext(stripTypeScriptTypes(source, { mode: 'transform' }), ctx);
  const handle = vm.runInContext('handle', ctx);
  async function call(name, args = {}, options = {}) {
    const request = new Request('https://example.supabase.co/functions/v1/pase-de-planta-mcp', {
      method: 'POST', headers: { 'Content-Type': 'application/json',
        ...(options.token === null ? {} : { Authorization: 'Bearer ' + (options.token || 'a'.repeat(64)) }),
        ...(options.origin ? { Origin: options.origin } : {}) },
      body: JSON.stringify({ userId: 'site-user', email: 'owner@example.org', name, args }),
    });
    const response = await handle(request); return { status: response.status, body: await response.json() };
  }
  assert.equal((await call('listar_camas', {}, { token: null })).status, 401);
  assert.equal((await call('listar_camas', {}, { token: 'forged' })).status, 401);
  assert.equal((await call('listar_camas', {}, { origin: 'https://www.ictusgps.com' })).status, 403);
  permitted = false;
  assert.notEqual((await call('listar_camas')).status, 200);
  assert.deepEqual(reads, []);
  permitted = true;
  assert.equal((await call('listar_camas')).body.aplicacion, 'Pase de Planta');
  const admission = { cama: 'B4UI1', diagnostico: 'caso ficticio', historia: 'Prueba ficticia.', sexo: 'mujer',
    edad: 60, cargo: 'ictus', revision_esperada: 0, anonimizado: true, confirmado: true };
  assert.equal((await call('registrar_ingreso', { ...admission, confirmado: false })).status, 400);
  assert.equal(commits, 0);
  assert.equal((await call('registrar_ingreso', admission)).body.guardado, true);
  assert.equal((await call('registrar_ingreso', admission)).body.repetido, true);
  assert.equal(commits, 1);
  assert.equal(Object.keys(current.cases).length, 1);
  assert.equal((await call('registrar_evolucion', { cama: 'B4UI1', caso_id: 'changed-patient',
    revision_esperada: 1, anonimizado: true, confirmado: true, texto: 'Evolución ficticia.' })).status, 400);
  permitted = false;
  assert.equal((await call('registrar_ingreso', admission)).status, 400);
  assert.equal(commits, 1);
});
