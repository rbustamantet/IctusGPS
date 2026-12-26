import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentIndicators, indicatorTables, indicatorSettings } from '../src/operational-statistics.js';
import { makeStatisticsReport, statisticsSnapshot } from '../src/report-model.js';
import { calculateStatistics } from '../src/statistics.js';
import { reportDefinition } from '../src/pdf-definition.js';
const today='2026-12-25';
const event=(stage,date)=>({stage,date});
const cases=[
 {bed:'B4UI1',admission:'2026-12-01',transfer:'managed',transferEvents:[event('assessment','2026-12-01'),event('accepted','2026-12-02'),event('declined','2026-12-03'),event('assessment','2026-12-20'),event('accepted','2026-12-22'),event('managed','2026-12-24')]},
 {bed:'B4UI2',admission:'2026-12-18',transfer:'accepted',transferEvents:[event('assessment','2026-12-23'),event('accepted','2026-12-24')]},
 {bed:'B442.A',admission:'2026-11-20',transfer:'assessment'},
 {bed:'B443.A',admission:'2026-12-11',transfer:'declined',transferEvents:[event('assessment','2026-12-01')]},
 {bed:'URG1',admission:'incorrecta',transfer:'none'},
 {bed:'UCRI1',admission:'2026-12-26',transfer:'none'},
].map((c,i)=>({...c,id:'ficticio-'+i,cargo:'ictus',diagnosis:'CASO FICTICIO'}));
const census={cases:Object.fromEntries(cases.map(c=>[c.bed,c])),extra:['URG1','UCRI1']};

test('current occupancy uses registered UI and ward capacity without ectopic or emergency beds',()=>{
 const n=currentIndicators(census,today);
 assert.deepEqual(n.occupancy.map(r=>[r.occupied,r.capacity]),[[2,7],[2,21],[4,28]]);
 assert.equal(n.occupancy[2].percent,100*4/28);
 const empty=currentIndicators({cases:{},extra:[]},today);
 assert.ok(empty.occupancy.every(r=>r.percent===0 && r.free===r.capacity));
 assert.ok(!JSON.stringify(empty).includes('NaN'));
});

test('prolonged stays use strict cumulative thresholds and exclude unknown or future dates explicitly',()=>{
 const n=currentIndicators(census,today);
 assert.deepEqual(n.prolonged.map(r=>r.count),[3,2,1]);
 assert.deepEqual(n.prolonged.map(r=>r.percent),[75,50,25]);
 assert.equal(n.validStays,4);assert.equal(n.missingStays,2);
 const changed=currentIndicators(census,today,{stayThresholds:[7,24,35],delayThreshold:0});
 assert.deepEqual(changed.prolonged.map(r=>r.count),[3,1,0]);
 const unknown=currentIndicators({cases:{URG1:cases[4]},extra:['URG1']},today);
 assert.ok(unknown.prolonged.every(r=>r.percent===null));
 assert.ok(indicatorTables(unknown).prolonged.rows.every(r=>r[1]==='—'));
});

test('transfer delay medians use the current request cycle and report missing dates without treating them as zero',()=>{
 const n=currentIndicators(census,today);
 assert.equal(n.pending,3);
 assert.deepEqual(n.delays.map(r=>[r.sample,r.eligible,r.median,r.above]),[[2,3,3.5,1],[2,2,2,1],[1,1,1,0]]);
 assert.equal(n.delays[0].missing,1);
 const unknown=currentIndicators({cases:{B4UI1:{...cases[0],transferEvents:[event('assessment','2026-12-26'),event('accepted','incorrecta')]}},extra:[]},today);
 assert.ok(unknown.delays.every(r=>r.median===null && r.above===null));
 const none=currentIndicators({cases:{},extra:[]},today);
 assert.ok(none.delays.every(r=>r.sample===0 && r.median===null));
});

test('custom thresholds are validated and PDF reports use the same current figures and labels as the screen',()=>{
 for(const value of [{stayThresholds:[7,7,30],delayThreshold:2},{stayThresholds:[7,14,30],delayThreshold:-1},{stayThresholds:[7,14,30.5],delayThreshold:2}])
  assert.throws(()=>indicatorSettings(value),/umbrales/);
 const settings={stayThresholds:[5,10,20],delayThreshold:4};
 const history=statisticsSnapshot(calculateStatistics(cases,[],'2026-12-25',today),'2026-12-25',today,0);
 const report=makeStatisticsReport(census,history,today+'T12:00:00Z',settings);
 const expected=indicatorTables(currentIndicators(census,today,settings));
 assert.deepEqual(report.indicators,expected);
 const differentPeriod={...history,start:'2026-01-01'};
 assert.deepEqual(makeStatisticsReport(census,differentPeriod,today+'T12:00:00Z',settings).indicators,expected);
 const definition=reportDefinition({kind:'statistics',statistics:history,indicators:settings},census);
 for(const group of Object.values(expected)){
  const node=definition.content.find(n=>n.stack?.[0]?.text===group.title);
  assert.ok(node,group.title);
  assert.deepEqual(node.stack.find(n=>n.table).table.body[0].map(c=>c.text),group.headers);
 }
 assert.match(JSON.stringify(definition.content),/Casos > 4 d/);
 assert.match(JSON.stringify(definition.content),/Más de 20 días/);
});

test('service occupancy counts every active patient against the fixed assigned capacity and may exceed 100 percent',()=>{
 const active=Array.from({length:37},(_,i)=>({...cases[0],id:'ficticio-'+i,bed:i<7?'B4UI'+(i+1):'URG'+i}));
 const s={cases:Object.fromEntries(active.map(c=>[c.bed,c])),extra:active.slice(7).map(c=>c.bed)};
 const n=currentIndicators(s,today);
 assert.deepEqual(n.serviceOccupancy,{occupied:37,assigned:28,percent:100*37/28,excess:9});
 assert.ok(n.occupancy[2].percent<100);
 assert.deepEqual(currentIndicators({...s,extra:[...s.extra,'URG99','UCRI99']},today).serviceOccupancy,n.serviceOccupancy);
 for(const count of [0,27,28,29]){
  const subset={...s,cases:Object.fromEntries(active.slice(0,count).map(c=>[c.bed,c]))};
  const result=currentIndicators(subset,today).serviceOccupancy;
  assert.equal(result.percent,100*count/28);assert.equal(result.excess,Math.max(0,count-28));
 }
 assert.equal(indicatorTables(n).serviceOccupancy.rows[2][1],'132,1 %');
});

test('indicator lists match valid samples, thresholds and current transfer cycles',()=>{
 const groups = new Map();
 const n = currentIndicators(census,today,undefined,groups);
 const stats = calculateStatistics(cases,[],'2026-12-01',today,today,groups);
 assert.deepEqual(groups.get('stay'),cases.slice(0,4));
 assert.deepEqual(groups.get('stay-7'),[cases[0],cases[2],cases[3]]);
 assert.deepEqual(groups.get('outside'),[cases[4],cases[5]]);
 assert.deepEqual(groups.get('transfer-pending'),[cases[1]]);
 assert.deepEqual(groups.get('transfer-awaiting_transfer'),[cases[0]]);
 assert.equal(groups.get('eligible-assessment').length,3);
 assert.deepEqual(groups.get('delay-assessment').map(r=>r.delay.days),[5,2]);
 assert.deepEqual(groups.get('above-assessment').map(r=>r.record),[cases[0]]);
 for(const row of n.occupancy) assert.equal(groups.get('area-'+row.key).length,row.occupied);
 for(const row of n.prolonged) assert.equal(groups.get('stay-'+row.threshold).length,row.count);
 for(const row of stats.currentTransfer) assert.equal(groups.get('transfer-'+row.stage).length,row.count);
 assert.deepEqual(stats,calculateStatistics(cases,[],'2026-12-01',today,today));
 assert.deepEqual(n,currentIndicators(census,today));
});

test('history groups preserve repeated events, admission location, Madrid dates and reused beds',()=>{
 const groups=new Map();
 const archived=[
  {...cases[0],id:'archived',admissionCargo:'general',admissionZone:'er',dischargedAt:'2026-12-24T23:15:00Z'},
  {...cases[1],id:'unknown',admission:null,dischargedAt:'2026-12-01T10:00:00Z'}
 ];
 const stats=calculateStatistics([cases[0]],archived,'2026-12-01',today,today,groups);
 assert.deepEqual(groups.get('history-zone-er'),[archived[0]]);
 assert.deepEqual(groups.get('history-general'),[archived[0]]);
 assert.deepEqual(groups.get('history-discharged'),archived);
 assert.deepEqual(groups.get('history-stay'),[archived[0]]);
 assert.equal(groups.get('history-day-2026-12-01').length,2);
 assert.equal(groups.get('history-event-assessment').filter(r=>r.record===archived[0]).length,2);
 for(const row of stats.transferHistory) assert.equal(groups.get('history-event-'+row.stage).length,row.count);
 const month=new Map();
 calculateStatistics([],archived,'2026-09-01',today,today,month);
 assert.deepEqual(month.get('history-day-2026-12'),[archived[0]]);
});
