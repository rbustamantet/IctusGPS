import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {base,change,date,restoreCase} from '../src/model.js';

test('restoration is atomic, permission-checked and idempotent, with no duplicate admission or discharge',async()=>{
 const db=new PGlite(),actor='10000000-0000-4000-8000-000000000001',sid='20000000-0000-4000-8000-000000000001';
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);`);
  for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort()) await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
  await db.query(`insert into auth.users values($1,'owner@example.org',now());`,[actor]);
  await db.exec(`insert into pdp_members(email,name,role) values('owner@example.org','Prueba','owner');`);
  await db.query(`insert into pdp_privacy(user_id,session_id,version) values($1,$2,'pase-privacidad-2026-12-25-v2');`,[actor,sid]);
  const admitted=change(base(),{action:'admit',bed:'B4UI1',case:{diagnosis:'FICTICIO',admission:date(),history:'Historia inventada'}},'Prueba');
  const c=admitted.next.cases.B4UI1;
  const discharge=change(admitted.next,{action:'discharge',bed:'B4UI1',caseId:c.id},'Prueba');
  await db.query('update pdp_census set state=$1,revision=$2',[JSON.stringify(discharge.next),discharge.next.revision]);
  await db.query('insert into pdp_archive(id,record,discharged_at) values($1,$2,$3)',[c.id,JSON.stringify(discharge.archive),discharge.archive.dischargedAt]);
  await db.query('insert into pdp_daily(day,total) values($1,1)',[c.admission]);
  const restored=restoreCase(discharge.next,discharge.archive,'B442.A','Prueba');
  const request='30000000-0000-4000-8000-000000000001';
  const args=[actor,sid,discharge.next.revision,request,'restore-fingerprint',JSON.stringify(restored.next),c.id,JSON.stringify(discharge.archive),'B442.A'];
  const call=params=>db.query('select pdp_restore($1,$2,$3,$4,$5,$6,$7,$8,$9) state',params);
  await db.exec('set role authenticated');await assert.rejects(call(args),/permission denied/);await db.exec('reset role');
  await db.exec('set role service_role');
  await assert.rejects(call(args.map((v,i)=>i===2?0:v)),/revision_conflict/);
  assert.equal((await db.query('select count(*)::int n from pdp_archive')).rows[0].n,1);
  await assert.rejects(call(args.map((v,i)=>i===7?JSON.stringify({...discharge.archive,history:'alterada'}):v)),/archive_changed/);
  const result=(await call(args)).rows[0].state;
  assert.equal(result.cases['B442.A'].id,c.id);
  assert.equal((await db.query('select count(*)::int n from pdp_archive')).rows[0].n,0);
  assert.equal((await db.query('select total from pdp_daily')).rows[0].total,1);
  assert.equal((await call(args)).rows[0].state.revision,restored.next.revision);
  assert.equal((await db.query("select count(*)::int n from pdp_audit where action='restore'")).rows[0].n,1);
  await assert.rejects(call(args.map((v,i)=>i===4?'different':v)),/duplicate_request/);
  await db.exec('reset role');await db.query('update pdp_privacy set ended_at=now() where user_id=$1',[actor]);
  await db.exec('set role service_role');await assert.rejects(call(args),/privacy_required/);
 } finally {await db.close();}
});
