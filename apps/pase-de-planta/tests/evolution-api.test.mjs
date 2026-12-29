import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {validPrivacySession,PRIVACY_NOTICE_VERSION} from '../src/privacy.js';

test('Note API binds actor to verified identity and enforces session, operation and confirmation',async()=>{
  const uid=crypto.randomUUID(),session=crypto.randomUUID(),calls=[];
  let role='owner',accepted=true;
  const admin={
    auth:{getUser:async()=>({data:{user:{id:uid,email:'a@example.invalid',email_confirmed_at:'confirmed'}}})},
    from(table){
      return {select(){return this},eq(){return this},is(){return this},gt(){return this},
        maybeSingle:async()=>({data:table==='pdp_members'?{active:true,role}:accepted?{}:null})};
    },
    rpc:async(name,params)=>{
      assert.equal(name,'pdp_note_bin');calls.push(params);
      return {data:params.p_op==='access'?true:{items:[],revision:2}};
    }
  };
  const src=(await readFile('supabase/functions/pase-de-planta/index.ts','utf8'))
    .replace(/^import .*$/gm,'').replace(/const admin = createClient[^]*?\}\s*\);/,'')
    .replace('export async function handle','async function handle').replace('Deno.serve(handle);','return handle;');
  const js=stripTypeScriptTypes(src.replace('return handle;',''),{mode:'transform'});
  const fn=new Function('admin','validPrivacySession','PRIVACY_NOTICE_VERSION',js+'\nreturn handle;')(admin,validPrivacySession,PRIVACY_NOTICE_VERSION);
  const api=(method,body={},path='/api/evolution-trash')=>fn(new Request('https://example.invalid/',{
    method:'POST',headers:{Authorization:'Bearer synthetic'},body:JSON.stringify({method,path,body:{privacySession:session,...body}})}));
  const op={action:'trashEvolution',noteId:crypto.randomUUID(),caseId:crypto.randomUUID(),requestId:crypto.randomUUID(),
    revision:1,confirmed:true,p_actor:crypto.randomUUID()};
  assert.equal((await (await api('GET',{},'/api/me')).json()).noteCustodian,true);
  for(role of ['staff','admin']){
    assert.equal((await api('GET')).status,403);
    assert.equal((await api('POST',op)).status,403);
  }
  role='owner';accepted=false;
  assert.equal((await api('GET')).status,403);
  accepted=true;
  assert.equal((await api('POST',{...op,confirmed:false})).status,400);
  assert.equal((await api('POST',{...op,action:'other'})).status,400);
  assert.equal(calls.length,1);
  assert.equal((await api('GET')).status,200);
  assert.equal((await api('POST',op)).status,200);
  assert.equal((await api('POST',{...op,action:'restoreEvolution'})).status,200);
  assert.deepEqual(calls.map(x=>x.p_op),['access','list','trashEvolution','restoreEvolution']);
  assert.ok(calls.every(x=>x.p_actor===uid));
  assert.equal(calls.at(-1).p_note,op.noteId);
});
