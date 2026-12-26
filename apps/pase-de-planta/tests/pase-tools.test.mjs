import { test } from 'node:test';
import assert from 'node:assert/strict';
import { base, change, date, restoreCase, summary } from '../src/model.js';
import { briefCase, briefSummary, latestEvolution, matchesBedSearch, createEvolutionDrafts } from '../src/pase-tools.js';
import { makeBriefReport } from '../src/report-model.js';
import { reportDefinition } from '../src/pdf-definition.js';
const admit=()=>change(base(),{action:'admit',bed:'B4UI1',case:{diagnosis:'CASO FICTICIO',admission:date(),history:'Historia de prueba',focus:'RM pendiente',observations:'OBSERVACION_PRIVADA'}},'Prueba').next;

test('bed and diagnosis search tolerates accents, case and bed separators without changing input',()=>{
 const c={diagnosis:'ICTUS ISQUÉMICO. FA DE NOVO.'};
 for(const q of ['b453b','B453.B','isquemico','ICTUS FA','  de novo ']) assert.ok(matchesBedSearch('B453.B',c,q),q);
 assert.equal(matchesBedSearch('B453.B',c,'epilepsia'),false);
 assert.ok(matchesBedSearch('B4UI6',null,'ui6'));
 assert.ok(matchesBedSearch('B453.B',c,''));
});

test('brief reports select the latest clinical evolution and omit history, older notes, observations and completed tasks',()=>{
 const c={...Object.values(admit().cases)[0],tasks:[{id:'a',text:'Solicitar EEG',done:false},{id:'b',text:'HECHO_NO_INCLUIR',done:true}],evolutions:[
  {date:'2026-12-24',at:'2026-12-24T11:00:00Z',text:'Evolución actual'},
  {date:'2026-12-20',at:'2026-12-25T13:00:00Z',text:'ANTIGUA_NO_INCLUIR'},
 ]};
 assert.equal(latestEvolution(c).text,'Evolución actual');
 const text=briefSummary(c);assert.match(text,/Evolución actual/);assert.match(text,/Solicitar EEG/);
 for(const token of ['Historia de prueba','ANTIGUA_NO_INCLUIR','OBSERVACION_PRIVADA','HECHO_NO_INCLUIR']) assert.ok(!text.includes(token));
 assert.ok(!summary(c).includes('HECHO_NO_INCLUIR'));
 const report=makeBriefReport([c]);assert.deepEqual(report.cases,[briefCase(c)]);
 const pdf=reportDefinition({kind:'brief'},{cases:{}},[c]);assert.match(JSON.stringify(pdf.content),/Evolución actual/);
 assert.ok(!JSON.stringify(pdf.content).includes('OBSERVACION_PRIVADA'));
});

test('evolution drafts survive reopening and reload in the same tab, remain scoped, expire and clear explicitly',()=>{
 const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 let now=100000000;
 const store=createEvolutionDrafts(storage,'drafts',()=>now),fields={date:'2026-12-25',text:'Borrador ficticio'};
 store.set('user:session','case-1',fields);
 const reload=createEvolutionDrafts(storage,'drafts',()=>now);
 assert.deepEqual(reload.get('user:session','case-1'),fields);assert.equal(reload.get('other:session','case-1'),null);
 reload.prune('user:session',['case-2']);assert.equal(reload.has('user:session'),false);
 store.set('user:session','case-1',fields);now+=86400001;
 assert.equal(store.get('user:session','case-1'),null);
 store.set('user:session','case-2',fields);store.clear();assert.equal(values.has('drafts'),false);
 const unavailable=createEvolutionDrafts({getItem(){throw Error();},setItem(){throw Error();},removeItem(){throw Error();}});
 unavailable.set('session','case-1',fields);assert.deepEqual(unavailable.get('session','case-1'),fields);
});

test('checklist operations are validated, preserve history and notes, and survive accidental-discharge recovery',()=>{
 let s=admit(),c=s.cases.B4UI1,id=c.id;
 s=change(s,{action:'task',taskAction:'add',bed:c.bed,caseId:id,text:'Valorar deglución'},'Prueba').next;
 const task=s.cases.B4UI1.tasks.find(t=>t.text==='Valorar deglución');
 s=change(s,{action:'task',taskAction:'toggle',taskId:task.id,done:true,bed:c.bed,caseId:id},'Otro').next;
 assert.equal(s.cases.B4UI1.tasks.find(t=>t.id===task.id).done,true);
 const edited=change(s,{action:'edit',bed:c.bed,caseId:id,case:{...s.cases.B4UI1,diagnosis:'CASO FICTICIO EDITADO'}},'Otro').next;
 assert.deepEqual(edited.cases.B4UI1.tasks,s.cases.B4UI1.tasks);
 assert.throws(()=>change(s,{action:'task',taskAction:'add',bed:c.bed,caseId:'wrong',text:'Prueba'},'Prueba'),/cambiado/);
 assert.throws(()=>change(s,{action:'task',taskAction:'add',bed:c.bed,caseId:id,text:'DNI: 12345678X'},'Prueba'),/identificadores/);
 const discharged=change(s,{action:'discharge',bed:c.bed,caseId:id},'Prueba');
 const restored=restoreCase(discharged.next,discharged.archive,'B442.A','Otro');
 const recovered=restored.next.cases['B442.A'];
 assert.equal(recovered.id,id);assert.equal(recovered.admission,c.admission);assert.equal(recovered.history,c.history);
 assert.deepEqual(recovered.tasks,s.cases.B4UI1.tasks);assert.deepEqual(recovered.evolutions,c.evolutions);
 assert.equal(recovered.dischargedAt,undefined);assert.equal(recovered.recoveryHistory.length,1);
 assert.equal(recovered.recoveryHistory[0].dischargedAt,discharged.archive.dischargedAt);
 assert.equal(restored.next.recentEvents.at(-1).type,'restore');
 assert.throws(()=>restoreCase(restored.next,discharged.archive,'B442.A','Prueba'),/ocupada/);
 assert.throws(()=>restoreCase(restored.next,discharged.archive,'B4UI1','Prueba'),/ya está activo/);
 assert.throws(()=>restoreCase(discharged.next,discharged.archive,'NOEXISTE','Prueba'),/existente/);
 assert.equal(Object.keys(discharged.next.cases).length,0);
 const removed=change(restored.next,{action:'task',taskAction:'remove',taskId:task.id,bed:'B442.A',caseId:id},'Otro').next;
 assert.deepEqual(removed.cases['B442.A'].tasks.map(t=>t.text),['RM pendiente']);
});
