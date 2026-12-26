import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import * as model from '../src/model.js';
import * as statistics from '../src/statistics.js';
import * as privacy from '../src/privacy.js';

const userId='10000000-0000-4000-8000-000000000001';
const sid='20000000-0000-4000-8000-000000000001';
function harness({authorized=true,accepted=true,confirmed=true}={}) {
  const reads=[],calls=[];
  const admin={ auth:{getUser:async token=>token==='valid-token'?{data:{user:{id:userId,email:'member@example.org',email_confirmed_at:confirmed?'2026-01-01':null,user_metadata:{full_name:'Prueba'}}},error:null}:{data:{user:null},error:{message:'invalid'}}},
    async rpc(name,args) {
      calls.push([name,structuredClone(args)]);
      return {data:name==='pdp_my_census'?{census:model.base(),caseIds:[]}:null,error:null};
    },
    from(table) {
      reads.push(table);
      const chain={select(){return chain},eq(){return chain},is(){return chain},gt(){return chain},
        maybeSingle:async()=>({data:table==='pdp_members'?(authorized?{email:'member@example.org',role:'staff',active:true,name:'Prueba'}:null):table==='pdp_privacy'?(accepted?{version:privacy.PRIVACY_NOTICE_VERSION}:null):null,error:null}),
        single:async()=>({data:{state:model.base()},error:null}),
      };return chain;
    }};
  const ctx=vm.createContext({...model,...statistics,...privacy,createClient:()=>admin,Deno:{env:{get:()=> 'server-only'},serve:()=>{}},Request,Response,TextEncoder,crypto:globalThis.crypto,console});
  return {reads,calls,async init(){
    const source=(await readFile('supabase/functions/pase-de-planta/index.ts','utf8')).replace(/^import[\s\S]*?;\n/gm,'').replace('export async function handle','async function handle');
    vm.runInContext(stripTypeScriptTypes(source,{mode:'transform'}),ctx);
    this.handle=vm.runInContext('handle',ctx);return this;
  }, async call(path,options={}){
    const headers={'Content-Type':'application/json',Origin:options.origin||'https://www.ictusgps.com'};
    if(options.token!==null) headers.Authorization='Bearer '+(options.token||'valid-token');
    const request=new Request('https://example.supabase.co/functions/v1/pase-de-planta',{method:'POST',headers,body:JSON.stringify({method:options.method || 'GET',path,query:{privacySession:sid},body:{role:'owner',userId:'forged',...options.body}})});
    const response=await this.handle(request);return{status:response.status,data:await response.json(),headers:response.headers};
  }};
}
test('Edge API verifies JWT, confirmed email, allowlist and current privacy acknowledgment',async t=>{
  await t.test('missing or forged token cannot read any database table',async()=>{
    const h=await harness().init();
    assert.equal((await h.call('/api/census',{token:null})).status,401);
    assert.equal((await h.call('/api/census',{token:'forged'})).status,401);
    assert.deepEqual(h.reads,[]);
  });
  await t.test('unconfirmed account cannot access membership or census',async()=>{
    const h=await harness({confirmed:false}).init();
    assert.equal((await h.call('/api/census')).status,401);assert.deepEqual(h.reads,[]);
  });
  await t.test('an authenticated unauthorized email sees no registry data',async()=>{
    const h=await harness({authorized:false}).init();
    assert.equal((await h.call('/api/me')).data.role,null);
    assert.equal((await h.call('/api/census')).status,403);
    assert.ok(!h.reads.includes('pdp_census'));
  });
  await t.test('expired acknowledgment returns privacy_required before census read',async()=>{
    const h=await harness({accepted:false}).init();
    const r=await h.call('/api/census');assert.equal(r.status,403);assert.equal(r.data.code,'privacy_required');
    assert.ok(!h.reads.includes('pdp_census'));
  });
  await t.test('authorized member receives census; client-provided role never grants admin access',async()=>{
    const h=await harness().init();
    const r=await h.call('/api/census');assert.equal(r.status,200);assert.equal(r.data.revision,0);
    assert.equal(r.headers.get('Cache-Control'),'no-store');
    assert.equal((await h.call('/api/team')).status,403);
  });
  await t.test('unapproved origin is rejected before JWT or database processing',async()=>{
    const h=await harness().init();assert.equal((await h.call('/api/census',{origin:'https://other.example'})).status,403);
    assert.deepEqual(h.reads,[]);
  });
});

test('personal census and preferences use the authenticated user and only accept admission IDs',async()=>{
  const h=await harness().init(), id=crypto.randomUUID();
  const read=await h.call('/api/my-census');
  assert.equal(read.status,200);
  assert.deepEqual(read.data.caseIds,[]);
  const put=body=>h.call('/api/preferences',{method:'PUT',body});
  assert.equal((await put({selected:['B4UI1']})).status,409);
  assert.equal((await put({caseIds:['B4UI1']})).status,400);
  assert.equal((await put({caseIds:[id,id]})).status,200);
  assert.equal((await put({caseIds:[]})).status,200);
  assert.deepEqual(h.calls,[
    ['pdp_my_census',{p_actor:userId}],
    ['pdp_save_selection',{p_actor:userId,p_ids:[id]}],
    ['pdp_save_selection',{p_actor:userId,p_ids:[]}]
  ]);
  const denied=await harness({accepted:false}).init();
  assert.equal((await denied.call('/api/my-census')).status,403);
  assert.equal((await denied.call('/api/preferences',{method:'PUT',body:{caseIds:[]}})).status,403);
  assert.deepEqual(denied.calls,[]);
});
