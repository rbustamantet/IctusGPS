import { date, diagnosisTitle, displayDate, evolutionTime, transferLabel, zone } from './model.js';

const normalized = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function matchesBedSearch(bed, patient, query) {
  const q=normalized(query);
  if (!q) return true;
  const compact = text => text.replace(/[^a-z0-9]/g,'');
  if (compact(q) && compact(normalized(bed)).includes(compact(q))) return true;
  const hay=normalized(bed+' '+(patient?.diagnosis || ''));
  return q.split(/\s+/).every(word=>hay.includes(word));
}
export function latestEvolution(patient) {
  return (patient.evolutions || []).map((note,index)=>({note,index})).sort((a,b)=>
    String(b.note.date || '').localeCompare(String(a.note.date || '')) ||
    (Date.parse(b.note.at) || 0)-(Date.parse(a.note.at) || 0) || b.index-a.index)[0]?.note || null;
}
export function pendingText(patient, includeResolved=false) {
  const tasks=(patient.tasks || []).filter(t=>includeResolved || !t.done)
    .map(t=>(t.done ? '[x] ' : '[ ] ')+t.text);
  return [patient.focus || '',tasks.length ? 'Pendientes con casillas\n'+tasks.join('\n') : ''].filter(Boolean).join('\n\n') || 'No consta';
}
export function briefCase(patient) {
  const note=latestEvolution(patient);
  const flags=[patient.vigilance?'Vigilancia especial':null,
    patient.dischargeForecast?'Previsión de alta':null,
    zone(patient.bed)==='ui' && patient.unitExit?'Puede salir a planta':null,
    patient.transfer && patient.transfer!=='none' ? transferLabel(patient.transfer)+(patient.destination?' · '+patient.destination:'') : null].filter(Boolean);
  return { bed:patient.bed,diagnosis:diagnosisTitle(patient.diagnosis),
    evolution:note ? displayDate(note.date)+' · '+(evolutionTime(note)||'Hora no registrada')+'\n'+note.text : 'Sin evoluciones registradas.',
    focus:[pendingText(patient),...flags].join('\n') };
}
export const briefSummary = patient => {
  const c=briefCase(patient);
  return c.bed+' · '+c.diagnosis+'\n\nÚLTIMA EVOLUCIÓN\n'+c.evolution+'\n\nPENDIENTES\n'+c.focus;
};

// Drafts belong to one tab and one authorized session, never to the shared census.
export function createEvolutionDrafts(storage, key='pase-evolution-drafts-v1', now=()=>Date.now()) {
  let records={};
  try { records=JSON.parse(storage?.getItem(key)||'{}'); if (!records || typeof records!=='object' || Array.isArray(records)) records={}; } catch {}
  const persist=()=>{try {storage?.setItem(key,JSON.stringify(records));return !!storage;}catch{return false;}};
  const valid = record => record && typeof record.scope==='string' && typeof record.caseId==='string' &&
    record.fields && typeof record.fields.text==='string' && record.fields.text.length<=8000 &&
    typeof record.fields.date==='string' && record.fields.date.length<=10 &&
    Number.isFinite(record.savedAt) && record.savedAt<=now() && now()-record.savedAt<86400000;
  const prune=(scope,ids)=>{
    for(const [id,record] of Object.entries(records))
      if(!valid(record) || (record.scope===scope && ids && !ids.includes(record.caseId))) delete records[id];
    persist();
  };
  const id=(scope,caseId)=>JSON.stringify([scope,caseId]);
  prune();
  return {
    get(scope,caseId){prune();const r=records[id(scope,caseId)];return r ? structuredClone(r.fields) : null;},
    set(scope,caseId,fields){records[id(scope,caseId)]={scope,caseId,fields:structuredClone(fields),savedAt:now()};prune();return persist();},
    remove(scope,caseId){delete records[id(scope,caseId)];persist();},
    has(scope){prune();return Object.values(records).some(r=>r.scope===scope);},
    prune,
    clear(){records={};try{storage?.removeItem(key);}catch{}},
  };
}
