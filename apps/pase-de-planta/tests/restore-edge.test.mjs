import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as model from '../src/model.js';
import * as statistics from '../src/statistics.js';
import * as privacy from '../src/privacy.js';
const actor='10000000-0000-4000-8000-000000000001',sid='20000000-0000-4000-8000-000000000001';
async function harness({accepted=true,occupied=false}={}){
 const admitted=model.change(model.base(),{action:'admit',bed:'B4UI1',case:{diagnosis:'FICTICIO',admission:model.date(),history:'Historia original ficticia'}},'Prueba');
 const discharged=model.change(admitted.next,{action:'discharge',bed:'B4UI1',caseId:admitted.next.cases.B4UI1.id},'Prueba');
 let state=discharged.next,archived=discharged.archive,receipt=null;
 if(occupied) state=model.change(state,{action:'admit',bed:'B4UI1',case:{diagnosis:'OTRO FICTICIO',admission:model.date()}},'Prueba').next;
 const calls=[];
 const admin={auth:{getUser:async()=>({data:{user:{id:actor,email:'member@example.org',email_confirmed_at:'2026-01-01',user_metadata:{full_name:'Miembro'}}},error:null})},
  from(table){return{select(){return this;},eq(){return this;},is(){return this;},gt(){return this;},
   single:async()=>({data:{state},error:null}),
   maybeSingle:async()=>({data:table==='pdp_members'?{name:'Profesional autorizado',role:'staff',active:true}:
    table==='pdp_privacy'?(accepted?{version:privacy.PRIVACY_NOTICE_VERSION}:null):table==='pdp_archive'?(archived?{record:archived}:null):receipt,error:null})};},
  async rpc(name,args){calls.push({name,args});state=args.p_next;archived=null;receipt={user_id:actor,fingerprint:args.p_fingerprint};return{data:state,error:null};}};
 const ctx=vm.createContext({...model,...statistics,...privacy,createClient:()=>admin,Deno:{env:{get:()=> 'server-only'},serve:()=>{}},Request,Response,TextEncoder,crypto:globalThis.crypto});
 const source=(await readFile('supabase/functions/pase-de-planta/index.ts','utf8')).replace(/^import[\s\S]*?;\n/gm,'').replace('export async function handle','async function handle');
 vm.runInContext(stripTypeScriptTypes(source,{mode:'transform'}),ctx);
 const handle=vm.runInContext('handle',ctx);
 return{calls,archived:discharged.archive,revision:state.revision,async call(body){const r=await handle(new Request('https://example.supabase.co/functions/v1/pase-de-planta',{method:'POST',headers:{Authorization:'Bearer valid',Origin:'https://www.ictusgps.com'},body:JSON.stringify({method:'POST',path:'/api/restore',body:{...body,privacySession:sid}})}));return{status:r.status,data:await r.json()};}};
}
test('restore API reads the original from the server, ignores forged browser records and replays safely',async()=>{
 const h=await harness(),body={revision:h.revision,requestId:crypto.randomUUID(),archiveId:h.archived.id,bed:'B4UI1',record:{history:'FORJADA'}};
 const r=await h.call(body);assert.equal(r.status,200);assert.equal(r.data.cases.B4UI1.history,'Historia original ficticia');
 assert.equal(h.calls[0].name,'pdp_restore');assert.equal(h.calls[0].args.p_original.history,'Historia original ficticia');
 assert.equal((await h.call(body)).status,200);assert.equal(h.calls.length,1);
});
test('restore API blocks occupied destinations and expired privacy sessions before writing',async()=>{
 for(const [options,status] of [[{occupied:true},400],[{accepted:false},403]]){
  const h=await harness(options);const r=await h.call({revision:h.revision,requestId:crypto.randomUUID(),archiveId:h.archived.id,bed:'B4UI1'});
  assert.equal(r.status,status);assert.equal(h.calls.length,0);
 }
});
