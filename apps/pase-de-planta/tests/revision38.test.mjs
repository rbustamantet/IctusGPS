import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {base,change,restoreCase,date,fixed,sevenDays,orderedEvolutions,eventDates,transferDelays,summary,bedCode,stayDays} from '../src/model.js';
import {makeSummaryReport} from '../src/report-model.js';
import {latestEvolution} from '../src/pase-tools.js';

const bed='B4UI1',actor='Profesional de prueba';
const admit=(s,b=bed,history='')=>change(s,{action:'admit',bed:b,case:{diagnosis:'CONTROL',admission:sevenDays()[0],history}},actor).next;
const op=(s,msg,b=bed)=>change(s,{bed:b,caseId:s.cases[b].id,...msg},actor);

test('07. La segunda solicitud no hereda gestión, aceptación ni denegación',()=>{
 let s=admit(base());
 for(const stage of ['assessment','accepted','managed','declined','assessment'])
   s=op(s,{action:'transfer',stage,destinationCode:'rehab'}).next;
 assert.deepEqual(eventDates(s.cases[bed]),{assessment:date()});
 assert.equal(s.cases[bed].transferEvents.length,5);
 assert.deepEqual(transferDelays(s.cases[bed]).map(x=>x.key),['assessment']);
});

test('08. Migración con notas, 28 ingresos, escritura por encima del antiguo límite, alta y recuperación',async t=>{
 const db=new PGlite(); t.after(()=>db.close());
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);`);
 const files=(await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort();
 const migrate=async f=>db.exec(await readFile('supabase/migrations/'+f,'utf8'));
 const upgrade=files.findIndex(f=>f.endsWith('_episode_notes.sql'));
 assert.ok(upgrade>0);
 for(const f of files.slice(0,upgrade))await migrate(f);
 const uid=crypto.randomUUID(),sid=crypto.randomUUID();
 await db.query("insert into auth.users values($1,'prueba@example.invalid',now())",[uid]);
 await db.exec("insert into pdp_members(email,role) values('prueba@example.invalid','owner')");
 await db.query("insert into pdp_privacy(user_id,session_id,version) values($1,$2,'pase-privacidad-2026-12-25-v2')",[uid,sid]);
 let s=admit(base(),bed,'a'.repeat(1500));
 s=op(s,{action:'evolve',text:'Primera nota antes de migrar'}).next;
 const id=s.cases[bed].id;
 // The compact client size fits, even though spaces in PostgreSQL exceed 220 kB.
 s.sizeFixture=Array(1600).fill({note:'texto, con: espacios'});
 s.padding='x'.repeat(219987-Buffer.byteLength(JSON.stringify(s)));
 assert.equal(Buffer.byteLength(JSON.stringify(s)),220000);
 const seed=async()=>db.query('update pdp_census set state=$1,revision=$2',[JSON.stringify(s),s.revision]);
 await seed();
 await db.query('insert into pdp_preferences(user_id,selected) values($1,$2)',[uid,JSON.stringify([id])]);
 for(const f of files.slice(upgrade))await migrate(f);
 const snapshot=async()=> (await db.query('select public.pdp_my_census($1) data',[uid])).rows[0].data;
 assert.ok((await db.query('select octet_length(state::text) n from pdp_census')).rows[0].n>220000);
 assert.deepEqual((await db.query('select state from pdp_private.pre_episode_notes')).rows[0].state,s);
 const rollback=await readFile('scripts/undo-episode-notes.sql','utf8');
 assert.deepEqual(await snapshot(),{census:s,caseIds:[id]});
 await db.exec(rollback);
 assert.deepEqual(await snapshot(),{census:s,caseIds:[id]});
 delete s.sizeFixture; delete s.padding;
 await seed();
 await migrate(files[upgrade]);
 assert.deepEqual(await snapshot(),{census:s,caseIds:[id]});
 await db.exec('set role authenticated');
 await assert.rejects(db.query('select * from pdp_census'),/permission denied/);
 await assert.rejects(db.query('select * from pdp_private.episode_notes'),/permission denied/);
 await db.exec('reset role; set role service_role');
 await assert.rejects(db.query('select * from pdp_private.pre_episode_notes'),/permission denied/);
 await db.query('select pdp_save_selection($1,$2)',[uid,JSON.stringify([id])]);
 for(const b of fixed.slice(1))s=admit(s,b,'a'.repeat(1500));
 for(const day of sevenDays())for(const b of fixed)
   s=op(s,{action:'evolve',text:'x'.repeat(800),date:day},b).next;
 assert.ok(Buffer.byteLength(JSON.stringify(s))>220000);
 assert.ok(s.recentEvents.length>=196);
 await seed();
 const result=op(s,{action:'evolve',text:'Nota adicional'});
 const save=async(prev,next,arch=null,req=crypto.randomUUID())=>{
   const args=[uid,sid,prev.revision,req,'test-'+req,JSON.stringify(next),arch?JSON.stringify(arch):null,null,arch?'discharge':'evolve',bed,id];
   return (await db.query('select pdp_commit($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) result',args)).rows[0].result;
 };
 const uid2=crypto.randomUUID(),sid2=crypto.randomUUID();
 await db.exec('reset role');
 await db.query("insert into auth.users values($1,'segunda@example.invalid',now())",[uid2]);
 await db.exec("insert into pdp_members(email,role) values('segunda@example.invalid','staff')");
 await db.query("insert into pdp_privacy(user_id,session_id,version) values($1,$2,'pase-privacidad-2026-12-25-v2')",[uid2,sid2]);
 await db.exec('set role service_role');
 const other=(await db.query('select public.pdp_my_census($1) data',[uid2])).rows[0].data;
 assert.deepEqual(other,{census:s,caseIds:[]});
 assert.deepEqual((await snapshot()).caseIds,[id]);
 const competing=op(other.census,{action:'evolve',text:'Segundo profesional'}).next;
 const rid=crypto.randomUUID();
 const secondWriter=()=>db.query('select pdp_commit($1,$2,$3,$4,$5,$6,null,null,$7,$8,$9)',[uid2,sid2,s.revision,crypto.randomUUID(),'competing',JSON.stringify(competing),'evolve',bed,id]);
 await Promise.all([save(s,result.next,null,rid).then(saved=>assert.deepEqual(saved,result.next)),
   assert.rejects(secondWriter(),/revision_conflict/)]);
 assert.deepEqual((await db.query('select public.pdp_my_census($1) data',[uid2])).rows[0].data,{census:result.next,caseIds:[]});
 assert.deepEqual(await save(s,result.next,null,rid),result.next);
 assert.deepEqual((await snapshot()).census,result.next);
 assert.equal((await db.query("select state->'cases'->'B4UI1' ? 'evolutions' as present from pdp_private.pdp_census")).rows[0].present,false);
 await assert.rejects(save(s,result.next),/revision_conflict/);
 s=result.next;
 const damaged=structuredClone(s);damaged.revision++;damaged.cases[bed].evolutions=[];
 await assert.rejects(save(s,damaged),/missing_notes/);
 assert.deepEqual((await snapshot()).census,s);
 const out=op(s,{action:'discharge'});
 await save(s,out.next,out.archive);
 assert.deepEqual(await snapshot(),{census:out.next,caseIds:[]});
 assert.deepEqual((await db.query('select record from pdp_archive where id=$1',[id])).rows[0].record,out.archive);
 const restored=restoreCase(out.next,out.archive,bed,actor).next;
 await db.query('select pdp_restore($1,$2,$3,$4,$5,$6,$7,$8,$9)',[uid,sid,out.next.revision,crypto.randomUUID(),'recover',JSON.stringify(restored),id,JSON.stringify(out.archive),bed]);
 assert.deepEqual(await snapshot(),{census:restored,caseIds:[]});
 await db.exec('reset role');
 await assert.rejects(db.exec(rollback),/rollback_exceeds_old_capacity/);
 await db.exec('rollback');
 assert.deepEqual(await snapshot(),{census:restored,caseIds:[]});
});

test('10. Rechazo de días inexistentes y aceptación del 29 de febrero bisiesto',()=>{
 assert.equal(stayDays('2024-02-29','2024-03-01'),1);
 for(const d of ['2025-02-29','2024-02-30','2024-09-31','0000-01-01']){
   assert.throws(()=>change(base(),{action:'admit',bed,case:{admission:d,diagnosis:'Prueba'}},actor),/Fecha/);
   const s=change(base(),{action:'admit',bed,case:{admission:'2020-01-01',diagnosis:'Prueba'}},actor).next;
   assert.throws(()=>op(s,{action:'evolve',date:d,text:'Nota'}),/Fecha/);
 }
});

test('12. La ficha, el texto y el PDF respetan la fecha clínica sin modificar el original',()=>{
 const c=admit(base()).cases[bed];
 c.evolutions=[{date:'2025-02-03',text:'actual',at:'2025-02-03T14:00Z'},{date:'2025-01-31',text:'previa',at:'2025-02-04T10:00Z'},{date:'2025-02-03',text:'intermedia',at:'2025-02-03T08:00Z'}];
 const expected=['previa','intermedia','actual'];
 assert.deepEqual(orderedEvolutions(c).map(n=>n.text),expected);
 assert.deepEqual(makeSummaryReport([c]).cases[0].evolutions.map(n=>n.text),expected);
 assert.match(summary(c),/previa.*intermedia.*actual/s);
 assert.equal(latestEvolution(c).text,'actual');assert.equal(c.evolutions[0].text,'actual');
});

test('13. Los separadores no pueden duplicar camas ni reactivar las retiradas',()=>{
 const s=admit(base());
 for(const alias of ['B442-A','B442/A','B442A','B448-A','B4UI-08'])
   assert.throws(()=>change(s,{action:'addBed',bed:alias},actor));
 assert.equal(bedCode('b442-a'),'B442.A');
 assert.throws(()=>op(s,{action:'move',target:'B448/A',createTarget:true}));
 const prior={...s,extra:['B333-A']};
 assert.throws(()=>change(prior,{action:'addBed',bed:'B333.A'},actor));
 const moved=op(prior,{action:'move',target:'B333-A'}).next;
 assert.equal(moved.cases['B333-A'].id,s.cases[bed].id);
});

test('El complemento mantiene planificación y antecedentes de traslado durante el ingreso',async()=>{
 const {writeOperation}=await import('../supabase/functions/pase-de-planta-mcp/operations.js');
 const args={cama:bed,sexo:'mujer',edad:60,diagnostico:'CONTROL FICTICIO',
   cargo:'ictus',historia:'Prueba',anonimizado:true,confirmado:true,revision_esperada:0,
   vigilancia_especial:true,posible_salida_ui:true,
   traslados:[{estado:'denegado',fecha:date()}]};
 const c=writeOperation('registrar_ingreso',args,base(),actor).next.cases[bed];
 assert.equal(c.vigilance,true);assert.equal(c.unitExit,true);assert.equal(c.transfer,'declined');
});
