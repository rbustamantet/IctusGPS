import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readdir,readFile} from 'node:fs/promises';
import {base,change,date,summary} from '../src/model.js';

test('Private bin follows the episode, preserves order and enforces the bound account',async t=>{
  const db=new PGlite(); t.after(()=>db.close());
  const id=()=>crypto.randomUUID(), owner=id(), other=id(), session=id(), bed='B4UI1';
  const query=async(q,args=[]) => (await db.query(q,args)).rows[0]?.v;
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);`);
  for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort()){
    if(file.endsWith('_evolution_trash.sql')){
      await query("insert into auth.users values($1,'a@example.invalid',now()),($2,'b@example.invalid',now())",[owner,other]);
      await db.exec("insert into pdp_members(email,role) values('a@example.invalid','owner'),('b@example.invalid','admin')");
      for(const uid of [owner,other])await query("insert into pdp_privacy(user_id,session_id,version) values($1,$2,'pase-privacidad-2026-12-25-v2')",[uid,session]);
    }
    await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
  }
  let s=change(base(),{action:'admit',bed,case:{diagnosis:'CONTROL',admission:date()}},'A').next;
  const episode=s.cases[bed].id;
  for(const text of ['primera','segunda','tercera']) s=change(s,{action:'evolve',text,caseId:episode,bed},'B').next;
  const original=s.cases[bed].evolutions;
  const seed=async()=>query('update pdp_census set state=$1,revision=$2',[JSON.stringify(s),s.revision]);
  await seed();
  const rpc=(op,n=0,uid=owner,rev=s.revision,request=id(),sid=session,ep=episode)=>
    query('select public.pdp_note_bin($1,$2,$3,$4,$5,$6,$7,$8) v',[uid,op,sid,rev,request,op+n,ep,original[n].id]);
  const del='trashEvolution',back='restoreEvolution';
  for(const role of ['anon','authenticated']){
    await db.exec('set role '+role);
    await assert.rejects(rpc('list'),/permission denied/);
    await assert.rejects(rpc(del),/permission denied/);
    await db.exec('reset role');
  }
  for(const role of ['admin','staff','owner']){
    await query("update pdp_members set role=$1 where email='b@example.invalid'",[role]);
    assert.equal(await rpc('access',0,other),false);
    for(const op of ['list',del,back])await assert.rejects(rpc(op,0,other),/not_authorized/);
  }
  await db.exec('set role service_role');
  assert.equal(await rpc('access'),true);
  await assert.rejects(rpc('list',0,owner,s.revision,id(),id()),/not_authorized/);
  await assert.rejects(rpc(del,0,owner,s.revision,id(),session,id()),/missing_episode/);
  const request=id(), rev=s.revision;
  s=await rpc(del,1,owner,rev,request);
  assert.deepEqual(await rpc(del,1,owner,rev,request),s);
  await assert.rejects(rpc(del,0,owner,rev),/revision_conflict/);
  assert.ok(!summary(s.cases[bed]).includes('segunda'));
  assert.deepEqual((await rpc('list')).items[0].note,original[1]);
  assert.equal(JSON.stringify(s).includes('segunda'),false);
  s=await rpc(del,0);s=await rpc(del,2);
  assert.deepEqual(s.cases[bed].evolutions,[]);
  s=await rpc(back,1);s=await rpc(back,2);s=await rpc(back,0);
  assert.deepEqual(s.cases[bed].evolutions,original);
  await assert.rejects(rpc(back,1),/cannot_restore/);
  s=await rpc(del,1);
  s=change(s,{action:'move',bed,caseId:episode,target:'B4UI2'},'B').next;
  await seed();
  assert.equal((await rpc('list')).items[0].currentBed,'B4UI2');
  const r=change(s,{action:'discharge',bed:'B4UI2',caseId:episode},'B');
  s=r.next;await seed();
  await query("insert into pdp_archive(id,record,discharged_at) values($1,$2,now())",[episode,JSON.stringify(r.archive)]);
  assert.equal((await rpc('list')).items[0].archived,true);
  s=await rpc(back,1);
  assert.deepEqual(await query("select record->'evolutions' v from pdp_archive"),original);
  assert.deepEqual(s.cases,{});
  s=await rpc(del,0);
  assert.equal(await query("select count(*)::int v from pdp_audit where evolution_id is not null"),9);
  await query("insert into pdp_audit(id,actor_id,action) values($1,$2,'resetMap')",[id(),owner]);
  assert.deepEqual((await rpc('list')).items,[]);
});
