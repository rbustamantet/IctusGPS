import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDailyReport } from '../src/report-model.js';

test('daily report distinguishes current census, Madrid admissions including same-day discharges, and forecasts',()=>{
  const today='2026-12-26';
  const moved={id:'a',bed:'B442.A',cargo:'general',admission:today,admissionCargo:'ictus',admissionZone:'ui',
    dischargeForecast:true};
  const prior={id:'b',bed:'B4UI1',cargo:'ictus',admission:'2026-12-25',unitExit:true};
  const discharged={id:'c',bed:'UCRI2',cargo:'general',admission:today,admissionCargo:'general',
    admissionZone:'ucri',dischargedAt:'2026-12-25T23:15:00Z',dischargeForecast:true};
  const r=makeDailyReport({cases:{a:moved,b:prior}},[discharged,moved],'2026-12-25T23:30:00Z');
  assert.equal(r.subtitle,'26/12/2026');
  assert.deepEqual([r.active,r.admissions,r.forecast],[2,2,1]);
  assert.deepEqual(r.byCargo,[['Ictus',1,1,0],['Neurología General',1,1,1]]);
  assert.deepEqual(r.byArea.map(row=>row.slice(1)),[[1,1,0],[1,0,1],[0,1,0]]);
});

test('daily report uses the current request, preserves zero and unknown delay, and skips denials',()=>{
  const base={cargo:'general',admission:'2026-12-01',destination:'Destino actual',history:'PRIVATE',diagnosis:'PRIVATE'};
  const event=(stage,day)=>({stage,date:'2026-12-'+day});
  const patient=(bed,transfer,transferEvents)=>({...base,bed,id:bed,transfer,transferEvents});
  const cases={
    a:patient('A1','accepted',[event('assessment',10),event('declined',11),event('assessment',24),event('accepted',25)]),
    b:patient('A2','managed',[event('assessment',19),event('accepted',23),event('managed',24),event('destination',25)]),
    c:patient('A3','assessment',[event('assessment',26)]),
    d:patient('A4','declined',[event('assessment',15),event('declined',22)]),
    e:{...patient('A5','pending',[event('accepted',25)]),destination:''},
  };
  const r=makeDailyReport({cases},[],'2026-12-26T08:00:00Z');
  assert.deepEqual(r.transfers.map(t=>[t.bed,t.days]),[['A2',7],['A1',2],['A3',0],['A5',null]]);
  assert.equal(r.transfers[0].destination,'Destino actual');
  assert.equal(r.transfers[1].requested,'2026-12-24');
  assert.equal(r.transfers[3].destination,'Sin especificar');
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE/);
});
