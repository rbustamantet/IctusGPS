const {chromium}=require('playwright'),assert=require('node:assert/strict');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
const m=await import('../src/model.js'),reg=await import('../src/privacy.js');
const b=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
const u={id:'local-user',email:'ejemplo@example.invalid',user_metadata:{full_name:'Profesional de prueba'}};
async function run(key,fn,role='staff',width=1366){
const p=await b.newPage({viewport:{width,height:820},locale:'es-ES',timezoneId:'Europe/Madrid',hasTouch:width<550,isMobile:width<550,permissions:['clipboard-write','clipboard-read']});
const errors=[]; p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message));
const $=s=>p.locator(s).first(),c=async s=>{await $(s).click();await sleep(50)},f=(s,v)=>$(s).fill(v), sel=(s,v)=>$(s).selectOption(v), txt=s=>$(s).innerText(),bed='[data-open="B4UI1"]',url='http://127.0.0.1:8745/www/pase-de-planta/';
const d=m.demoData();
if(key.startsWith('bin'))d.s=m.change(d.s,{action:'evolve',caseId:d.s.cases.B4UI1.id,bed:'B4UI1',text:'Ficticia de control'},'Otro servicio').next;
const st={census:d.s,caseIds:[]},arc=[{...d.s.cases.B4UI1,diagnosis:'ALTA FICTICIA CONTROL',dischargedAt:'2026-07-01T22:40:00Z',id:crypto.randomUUID()}],opt={delay:0,ok:true,revoked:false,invite:false};
await p.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined}));
await p.route('**/*',async r=>{
const req=r.request(),l=new URL(req.url()),reply=async(json,status=200)=>r.fulfill({json,status}).catch(()=>{});
if(l.origin==='http://127.0.0.1:8745'){
 if(l.pathname.endsWith('/config.json'))return reply({supabaseUrl:'https://demo-guia.supabase.co',publishableKey:'sb_publishable_fakeplaceholderforofflineuse'});
 return r.continue();
}
if(l.hostname!=='demo-guia.supabase.co')return r.abort();
if(l.pathname==='/auth/v1/token')return reply({access_token:'offline-example',refresh_token:'dummy',token_type:'bearer',expires_in:3600,user:u});
if(l.pathname==='/auth/v1/user')return reply(u);
if(l.pathname==='/auth/v1/logout')return reply({});
if(l.pathname.endsWith('/pase-de-planta')){
const {path,body}=req.postDataJSON();
switch(path){
case '/api/me':return reply({role,userId:u.id,noteCustodian:key.startsWith('bin') && !key.includes('other')});
case '/api/evolution-trash':{
 if(req.postDataJSON().method==='GET')return reply({items:opt.bin||[],more:false});
 const cs=Object.values(st.census.cases).concat(arc);
 const target=cs.find(x=>x.id===body.caseId);
 if(body.confirmed!==true||body.revision!==st.census.revision||!target)return reply({},409);
 if(body.action==='trashEvolution'){
   const note=target.evolutions.find(x=>x.id===body.noteId);
   if(!note)return reply({},409);
   opt.bin=[{note,bed:target.bed,caseId:target.id,deletedAt:new Date().toISOString(),archived:!!target.dischargedAt}];
   target.evolutions=target.evolutions.filter(x=>x!==note);
 }else{
   target.evolutions.push(opt.bin[0].note);opt.bin=[];
 }
 st.census.revision++;return reply(st.census);
}
case '/api/privacy/status':return reply({accepted:!!opt.accepted,version:reg.PRIVACY_NOTICE_VERSION});
case '/api/privacy/accept':opt.accepted=true;return reply({accepted:true,version:reg.PRIVACY_NOTICE_VERSION});
case '/api/privacy/end':return reply({});
case '/api/my-census':if(opt.revoked)return reply({error:'Acceso no disponible.'},403);if(!opt.ok)return r.abort();return reply(st);
case '/api/preferences':st.caseIds=body.caseIds;return reply({ok:true});
case '/api/archive':await sleep(opt.delay);return reply({items:arc,nextToken:null});
case '/api/statistics/archive':return reply({items:[],nextToken:null});
case '/api/team':await sleep(opt.delay);return reply({members:[{name:'Responsable de prueba',role:'owner'},...(opt.invite?[{role:'staff',email:'ejemplo2@example.invalid',userId:'ejemplo2@example.invalid'}]:[])]});
case '/api/team/invite':opt.invite=true;return reply({joinUrl:'https://www.ictusgps.com/www/pase-de-planta/'});
case '/api/change':if(opt.partial)return reply({revision:st.census.revision+1});if(opt.badSave)return r.fulfill({status:200,body:'invalid'});if(opt.conflict)return reply({error:'Actualiza el registro'},409);try{let rr=m.change(st.census,body,'Simulación');st.census=rr.next;return reply(st.census)}catch(e){return reply({error:e.message},400)}
}}
return r.abort()
});
try{
if(key==='11')await p.clock.install({time:new Date('2026-12-27T22:59:15.000Z')});
await p.goto(url);await f('#access-email',u.email);await f('#access-password','solo-prueba-local');await c('#signin');await c('#privacy-check');await c('#privacy-accept');await $('#help').waitFor();
await fn({p,$,c,f,sel,txt,bed,st,arc,opt});assert.deepEqual(errors,[]);console.log(key,"OK")
}catch(e){console.error(key,e.message.slice(0,500));process.exitCode=1;}finally{await p.close({runBeforeUnload:false})}}
const tests=[
...[390,1366].map(width=>['bin'+width,async({p,c,$,txt,bed,st,opt})=>{
 await c(bed);await c('[data-trash-note]');assert.match(await txt('#modal'),/Ficticia de control/);
 assert.equal(await $('#modal').evaluate(d=>d.scrollWidth>d.clientWidth),false);
 await c('#cancel');assert.ok(!opt.bin);await c('[data-trash-note]');await c('#confirm');
 await $('[data-copy-evolution]').waitFor({state:'detached'});
 assert.equal(st.census.cases.B4UI1.evolutions.length,0);
 await c('#close');await c('#secondary-menu summary');
 assert.ok(await $('#note-bin').isVisible());
 const box=await $('#note-bin').boundingBox();assert.ok(box.x>=0 && box.x+box.width<=width);
 await c('#note-bin');await c('[data-recover-note]');await c('#confirm');
 await $('[data-trash-note]').waitFor();assert.match(await txt('.evolution-note'),/Ficticia de control/);
 await c('#close');await c('#secondary-menu summary');await c('#archive');await c('[data-archive]');
 await c('#archived-notes');await c('[data-trash-note]');await c('#confirm');
 await $('[data-archive]').waitFor();assert.equal(opt.bin[0].archived,true);
 await c('#close');await c('#secondary-menu summary');await c('#note-bin');await c('[data-recover-note]');await c('#confirm');
 await $('[data-archive]').waitFor();await c('[data-archive]');assert.match(await txt('#summary'),/Ficticia de control/);
},'owner',width]),
...['admin','owner','staff'].map(role=>['bin-other-'+role,async({c,$,bed})=>{
 assert.equal(await $('#note-bin').count(),0);await c(bed);assert.equal(await $('[data-trash-note]').count(),0);
},role]),
['01',async({c,opt,$})=>{
 opt.delay=850;await c('#archive');await c('#logout');await sleep(1000);
 assert.ok(await $('#signin').isVisible());assert.equal(await $('[data-archive]').count(),0);
}],
['02',async({c,opt,$,bed})=>{
 opt.revoked=true;await c('#refresh');await $('#signin').waitFor();
 assert.equal(await $(bed).count(),0);assert.equal(await $('#map').count(),0);
}],
...['archive','team'].map(button=>['03 '+button,async({c,opt,f,$,bed})=>{
 opt.delay=1200;if(button==='team')await c('#secondary-menu summary');
 await c('#'+button);await c(bed);await c('#edit');await f('[name=history]','Editar');
 await sleep(1300);assert.equal(await $('[name=history]').inputValue(),'Editar');
},button==='team'?'owner':'staff']),
['04',async({c,opt,txt,$,bed,f})=>{
 opt.ok=false;await c('#refresh');await sleep(180);assert.match(await txt('#status'),/No se ha podido/);
 await c('#stats');assert.match(await txt('#status'),/No se ha podido/);
 await c('#stats-back');await $('#allSummary').waitFor();assert.match(await txt('#status'),/No se ha podido/);
 opt.ok=true;await c(bed);await c('#evolve');await f('#eform textarea','Nota');await c('#esave');
 await $('#modal').waitFor({state:'hidden'});assert.match(await txt('#status'),/^Sincronizado/);
}],
['05',async({c,bed,f,$})=>{
 await c(bed);await c('#evolve');await f('#eform textarea','Borrador de control');
 await c('#close');await c('#leave-editor');await c('#openDemo');await c('#logout');
 await $('#openDemo').waitFor();await c(bed);await c('#evolve');
 assert.equal(await $('#eform textarea').inputValue(),'Borrador de control');
}],
['06',async({c,bed,f,$})=>{
 await c(bed);await c('#evolve');await f('#eform textarea','Borrador');await c('[name=vigilance]');
 await c('#close');await c('#leave-editor');await c(bed);await c('#task-panel summary');
 await f('#task-text','Pendiente');await c('#task-add-form button');await c('#close');await c(bed);await c('#evolve');
 assert.ok(await $('[name=vigilance]').isChecked());
}],
['06 equipo',async({c,f,bed,st,$,txt})=>{
 await c(bed);await c('#evolve');await f('#eform textarea','Texto del borrador');
 await c('#close');await c('#leave-editor');
 st.census=m.change(st.census,{action:'planning',bed:'B4UI1',caseId:st.census.cases.B4UI1.id,flag:'vigilance',value:true},'Equipo de prueba').next;
 await c('#refresh');await sleep(200);await c(bed);await c('#evolve');
 assert.match(await txt('#draft-status'),/Vigilancia especial/);
 assert.ok(await $('[name=vigilance]').isChecked());
 await c('#esave');assert.ok(await $('#eform').isVisible());
 await c('#close');await c('#leave-editor');await c(bed);await c('#evolve');
 await c('#eform input[type=checkbox][required]');await c('#esave');
 await $('#modal').waitFor({state:'hidden'});assert.equal(st.census.cases.B4UI1.vigilance,true);
}],
['07',async({c,bed,sel,txt,p})=>{
 await c(bed);await c('#transferOpen');await c('[data-stage=accepted]');await c('[data-stage=managed]');
 await c('#decline-transfer');await c('#leave-editor');await sel('#transfer-destination','antequera');
 await c('[data-stage=assessment]');assert.equal(await p.locator('.transfer-step.recorded').count(),1);
 await c('#back-patient');assert.doesNotMatch(await txt('.transfer-overview'),/denegado|Pendiente de gestión/);
},'staff',360],
['09',async({c,txt})=>{await c('#archive');assert.match(await txt('.archiverow'),/02\/07\/2026/)}],
['11',async({c,p,$})=>{
 await c('#stats');await c('#stats-tab-history');await sleep(1800);
 assert.equal(await $('#stats-end').inputValue(),'2026-12-27');
 await p.clock.fastForward(70000);await p.waitForFunction(()=>document.querySelector('#stats-end')?.value==='2026-12-28');
 assert.equal(await $('#stats-end').inputValue(),'2026-12-28');
}],
['12',async({c,bed,p,f})=>{
 for(const [date,note] of [[m.date(),'Actual'],[m.sevenDays()[3],'Anterior']]){
  await c(bed);await c('#evolve');await f('[name=date]',date);await f('#eform textarea',note);await c('#esave')
 }
 await c(bed);assert.deepEqual(await p.locator('.evolution-note p').allTextContents(),['Anterior','Actual']);
 await c('[data-copy-evolution]');assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),'Anterior');
}],
['13',async({c,$,txt,f})=>{
 await c('#addBed');await f('#newbed','B442-A');await c('#confirm');
 assert.match(await txt('#modal-error'),/ya existe/);
 await f('#newbed','B448-A');await c('#confirm');assert.match(await txt('#modal-error'),/no válido|retirado/);
 assert.equal(await $('[data-open="B448-A"]').count(),0);
}],
['14',async({c,bed,f,$,txt,opt})=>{
 opt.badSave=true;await c(bed);await c('#evolve');await f('#eform textarea','Nota');await c('#esave');
 assert.match(await txt('#modal-error'),/Respuesta del servidor incompleta/);
 await c('#close');await c('#leave-editor');await c(bed);await c('#evolve');
 assert.equal(await $('#eform textarea').inputValue(),'Nota');
}],
['14 parcial',async({c,bed,f,$,txt,opt})=>{
 opt.partial=true;await c(bed);await c('#evolve');await f('#eform textarea','Nota');await c('#esave');
 assert.match(await txt('#modal-error'),/mapa recibido está incompleto/);
 await c('#close');await c('#leave-editor');await c(bed);assert.ok(await $('#edit').isVisible());
}],
['15',async({c,f,$,txt})=>{
 await c('#secondary-menu summary');await c('#team');await f('#email','ejemplo2@example.invalid');await c('#invite');
 await $('[data-revoke]').waitFor();assert.match(await txt('#invite-feedback'),/Correo autorizado/);
},'owner'],
['16',async({c,sel,$})=>{
 await c('[data-mode=mine]');await c('#allSummary');assert.equal(await $('#copy').count(),0);
 assert.equal(await $('#report-document').count(),0);await sel('#summary-scope','all');assert.ok(await $('#copy').isEnabled());
}]
];
try{for(let i=0;i<tests.length;i+=3)await Promise.all(tests.slice(i,i+3).map(t=>run(...t)))}finally{await b.close()}
})()
