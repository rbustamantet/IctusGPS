import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { base, change, date } from '../src/model.js';

const db = new PGlite();
const owner = '10000000-0000-4000-8000-000000000001';
const staff = '10000000-0000-4000-8000-000000000002';
const stranger = '10000000-0000-4000-8000-000000000003';
const sid = '20000000-0000-4000-8000-000000000001';
let counter = 0;
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; grant usage on schema auth to service_role;
  create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
  grant select on auth.users to service_role;`);
await db.exec(await readFile('supabase/migrations/202612250001_pase_de_planta.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20261225123202_privacy_notice_v2.sql','utf8'));
await db.query(`insert into auth.users values($1,'owner@example.org',now()),($2,'staff@example.org',now()),($3,'other@example.org',now())`, [owner,staff,stranger]);
await db.exec(`insert into pdp_members(email,role) values('owner@example.org','owner'),('staff@example.org','staff');`);
await db.query(`insert into pdp_privacy(user_id,session_id,version) values($1,$3,'pase-privacidad-2026-12-25-v2'),($2,$3,'pase-privacidad-2026-12-25-v2')`, [owner,staff,sid]);
const current = async () => (await db.query('select state from pdp_census')).rows[0].state;
async function commit(actor, previous, next, options={}) {
  const id = options.id || `30000000-0000-4000-8000-${String(++counter).padStart(12,'0')}`;
  const params=[actor,sid,previous.revision,id,options.hash||'test-request-'+id,JSON.stringify(next),options.archived?JSON.stringify(options.archived):null,options.admission||null,options.action||'admit','B4UI1',next.cases.B4UI1?.id||null];
  const result=await db.query('select pdp_commit($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) state',params);
  return {state:result.rows[0].state,id};
}
const candidate = s => change(s,{action:'admit',bed:'B4UI1',case:{diagnosis:'ejemplo ficticio',admission:date(),sex:'Mujer',age:60}},'Prueba');

test('Postgres transactions, idempotency, membership, RLS and cleanup', async t => {
  let first, result;
  await t.test('reject unauthorized actor and leave census unchanged', async () => {
    first = await current(); result = candidate(first);
    await assert.rejects(commit(stranger,first,result.next), /not_authorized/);
    assert.equal((await current()).revision,0);
  });
  const id = '40000000-0000-4000-8000-000000000001';
  await t.test('atomic admission writes census, counter, receipt and audit', async () => {
    const r=await commit(staff,first,result.next,{id,admission:result.admission});
    assert.equal(r.state.revision,1);
    assert.equal((await db.query('select total from pdp_daily')).rows[0].total,1);
    assert.equal((await db.query('select count(*)::int n from pdp_audit')).rows[0].n,1);
  });
  await t.test('replayed request returns current census and does not increment twice', async () => {
    assert.equal((await commit(staff,first,result.next,{id,admission:result.admission})).state.revision,1);
    assert.equal((await db.query('select total from pdp_daily')).rows[0].total,1);
    await assert.rejects(commit(owner,first,result.next,{id}), /duplicate_request/);
  });
  await t.test('a concurrent stale revision cannot overwrite a colleague', async () => {
    await assert.rejects(commit(owner,first,result.next), /revision_conflict/);
    assert.equal((await current()).revision,1);
  });
  await t.test('revocation and expired privacy acknowledgment block subsequent writes', async () => {
    const now=await current();
    const evolved=change(now,{action:'evolve',bed:'B4UI1',caseId:now.cases.B4UI1.id,text:'Prueba'},'Prueba').next;
    await db.exec("update pdp_members set active=false where email='staff@example.org'");
    await assert.rejects(commit(staff,now,evolved), /not_authorized/);
    await db.exec("update pdp_members set active=true where email='staff@example.org'");
    await db.query('update pdp_privacy set ended_at=now() where user_id=$1',[staff]);
    await assert.rejects(commit(staff,now,evolved), /privacy_required/);
    await db.query('update pdp_privacy set ended_at=null where user_id=$1',[staff]);
  });
  await t.test('old privacy notice cannot authorize a new write', async () => {
    const now=await current();
    const next=change(now,{action:'evolve',bed:'B4UI1',caseId:now.cases.B4UI1.id,text:'Prueba'},'Prueba').next;
    await db.query("update pdp_privacy set version='pase-pruebas-2026-12-25-v1' where user_id=$1",[staff]);
    await assert.rejects(commit(staff,now,next), /privacy_required/);
    await db.query("update pdp_privacy set version='pase-privacidad-2026-12-25-v2' where user_id=$1",[staff]);
  });
  await t.test('anonymous and ordinary authenticated SQL cannot read protected tables or invoke commits', async () => {
    for (const role of ['anon','authenticated']) {
      await db.exec('set role '+role);
      await assert.rejects(db.query('select * from pdp_census'), /permission denied/);
      await assert.rejects(db.query(`select pdp_manage_member($1,'outsider@example.org',false)`,[stranger]), /permission denied/);
      await db.exec('reset role');
    }
  });
  await t.test('only administrators manage email allowlist and owners are protected', async () => {
    await assert.rejects(db.query(`select pdp_manage_member($1,'new@example.org',false)`,[staff]), /admin_required/);
    await db.query(`select pdp_manage_member($1,'new@example.org',false)`,[owner]);
    assert.equal((await db.query("select active from pdp_members where email='new@example.org'")).rows[0].active,true);
    await assert.rejects(db.query(`select pdp_manage_member($1,'owner@example.org',true)`,[owner]), /protected_member/);
  });
  await t.test('discharge archives the exact case in the same transaction', async () => {
    const now=await current();
    const discharge=change(now,{action:'discharge',bed:'B4UI1',caseId:now.cases.B4UI1.id},'Prueba');
    await commit(staff,now,discharge.next,{action:'discharge',archived:discharge.archive});
    assert.equal(Object.keys((await current()).cases).length,0);
    assert.equal((await db.query('select count(*)::int n from pdp_archive')).rows[0].n,1);
  });
  await t.test('staff cannot reset; owner reset atomically removes archived test data and daily counters', async () => {
    const now=await current(), next={...base(),revision:now.revision+1,resetJob:null};
    await assert.rejects(commit(staff,now,next,{action:'resetMap'}),/owner_required/);
    await commit(owner,now,next,{action:'resetMap'});
    assert.equal((await db.query('select count(*)::int n from pdp_archive')).rows[0].n,0);
    assert.equal((await db.query('select count(*)::int n from pdp_daily')).rows[0].n,0);
  });
  await db.close();
});
