import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { base, change, date, demoData, evolutionTime, zone, recentActivity } from '../src/model.js';
import { calculateStatistics, statsArchiveRow } from '../src/statistics.js';
import { comparisonPeriod, periodComparison, statisticsSnapshot, makeSummaryReport, activityChart, validateStatisticsSnapshot } from '../src/report-model.js';
import { reportDefinition } from '../src/pdf-definition.js';

const newCase = () => ({ diagnosis: 'caso ficticio de prueba', admission: date(), sex: 'Mujer', age: 61, history: 'Ejemplo inventado.', focus: 'Prueba pendiente.', observations: 'NO_INCLUIR_EN_PDF' });
const admit = () => change(base(), { action: 'admit', bed: 'B4UI1', case: newCase() }, 'Prueba').next;
test('Madrid HH:MM and historical unknown times', () => {
  assert.equal(evolutionTime({ at: '2026-12-24T23:05:00Z' }), '00:05');
  assert.equal(evolutionTime({ at: '2026-07-01T22:04:00Z' }), '00:04');
  assert.equal(evolutionTime({}), null);
});
test('case edit, uppercase diagnosis and immutable admission', () => {
  let s = admit(); const id = s.cases.B4UI1.id;
  assert.equal(s.cases.B4UI1.diagnosis, 'CASO FICTICIO DE PRUEBA');
  assert.throws(() => change(s, { action: 'edit', bed: 'B4UI1', caseId: id, case: { ...newCase(), admission: '2020-01-01' } }, 'Otro'), /fecha inicial/);
  s = change(s, { action: 'edit', bed: 'B4UI1', caseId: id, case: { ...newCase(), diagnosis: 'cambio de prueba', vigilance: true } }, 'Otro').next;
  assert.equal(s.cases.B4UI1.admission, date());
  assert.equal(s.cases.B4UI1.vigilance, true);
  assert.equal(s.revision, 2);
});
test('notes, planning, transfers, move and discharge remain one ordered workflow', () => {
  let s = admit(); const id = s.cases.B4UI1.id;
  s = change(s, { action: 'evolve', bed: 'B4UI1', caseId: id, date: date(), text: 'Evolución ficticia', dischargeForecast: true }, 'Otro').next;
  assert.match(evolutionTime(s.cases.B4UI1.evolutions[0]), /^\d{2}:\d{2}$/);
  assert.equal(s.cases.B4UI1.dischargeForecast, true);
  for (const stage of ['assessment', 'accepted', 'managed'])
    s = change(s, { action: 'transfer', bed: 'B4UI1', caseId: id, stage, destinationCode: 'other', destinationOther: 'Centro ficticio' }, 'Prueba').next;
  assert.equal(s.cases.B4UI1.transferEvents.length, 3);
  assert.equal(calculateStatistics(Object.values(s.cases), [], '', date()).currentTransfer[2].count, 1);
  s = change(s, { action: 'move', bed: 'B4UI1', caseId: id, target: 'UCRI1', createTarget: true }, 'Prueba').next;
  assert.equal(zone('UCRI1'), 'ucri');
  assert.equal(s.cases.UCRI1.id, id);
  const result = change(s, { action: 'discharge', bed: 'UCRI1', caseId: id }, 'Prueba');
  assert.equal(result.archive.id, id);
  assert.equal(Object.keys(result.next.cases).length, 0);
  assert.ok(recentActivity(result.next).some(r => r.type === 'discharge'));
});
test('rejects stale case IDs, identifiers and occupied targets without changing input', () => {
  const s = admit(), original = JSON.stringify(s), id = s.cases.B4UI1.id;
  assert.throws(() => change(s, { action: 'discharge', bed: 'B4UI1', caseId: 'stale' }, 'Prueba'));
  assert.throws(() => change(s, { action: 'evolve', bed: 'B4UI1', caseId: id, text: 'Correo: paciente@example.org' }, 'Prueba'));
  assert.throws(() => change(s, { action: 'admit', bed: 'B4UI1', case: newCase() }, 'Prueba'));
  assert.equal(JSON.stringify(s), original);
});
test('full synthetic demonstration supports all three document models and statistics', () => {
  const { s, archive } = demoData(), active = Object.values(s.cases);
  const report = makeSummaryReport(active);
  assert.equal(JSON.stringify(report).includes('NO_INCLUIR_EN_PDF'), false);
  const x = calculateStatistics(active, archive.map(statsArchiveRow), '', date());
  const history = statisticsSnapshot(x, '', date(), archive.length);
  for (const selection of [{ kind: 'summary' }, { kind: 'activity' }, { kind: 'statistics', statistics: history }]) {
    const doc = reportDefinition(selection, s, active, true);
    assert.equal(doc.pageSize, 'A4');
    if(selection.kind==='statistics'){
      assert.equal(doc.content.length,3);
      assert.ok(doc.content.every(page=>JSON.stringify(page).includes('DATOS FICTICIOS')));
      continue;
    }
    assert.ok(doc.content.length > 3);
    assert.equal(doc.footer(1, 2).stack.find(node=>node.table).table.body[0][1].alignment,'center');
  }
});
test('Edge and frontend use identical domain validation; no AppDeploy backend dependency remains', async () => {
  for (const n of ['model.js','statistics.js','privacy.js'])
    assert.equal(await readFile('src/'+n,'utf8'), await readFile('supabase/functions/pase-de-planta/'+n,'utf8'));
  assert.ok(!(await readFile('src/pilot.js','utf8')).includes('@appdeploy'));
});

test('statistics distinguishes historic activity and the time of the current census',()=>{
 const {s,archive}=demoData(),active=Object.values(s.cases);
 const stats=calculateStatistics(active,archive.map(statsArchiveRow),'',date());
 const def=reportDefinition({kind:'statistics',statistics:statisticsSnapshot(stats,'',date(),archive.length)},s,active,false);
 const [first,second,third]=def.content.map(page=>page.stack.flatMap(n=>n.columns?.map(c=>c.text)??[]).join(' '));
 assert.match(first,/Todo el registro hasta el/);
 assert.match(first,/Situación actual/);
 for (const body of [second,third]) assert.match(body,/Situación a las \d{2}:\d{2} h del/);
 assert.doesNotMatch(first+second+third,/Madrid|DATOS FICTICIOS|B4UI1|Diagnóstico/);
});

test('admissions and discharges share dates and scale but retain separate episode lists',()=>{
  const active = [{id:'current',bed:'B4UI1',cargo:'ictus',admission:'2026-03-29'}];
  const archived = [
    {id:'old',bed:'B4UI1',cargo:'ictus',admission:'2026-03-20',dischargedAt:'2026-03-27T23:15:00Z'},
    {id:'both',bed:'B4UI2',cargo:'general',admission:'2026-03-29',dischargedAt:'2026-03-29T21:59:00Z'},
    {id:'night',bed:'B4UI3',cargo:'general',admission:'2026-03-23',dischargedAt:'2026-03-29T22:00:00Z'},
  ];
  const start='2026-03-28', end='2026-03-31', groups=new Map();
  const x=calculateStatistics(active,archived,start,end,end,groups);
  assert.deepEqual(x.timeline.map(r=>[r.day,r.total,r.discharged]),[
    ['2026-03-28',0,1],['2026-03-29',2,1],['2026-03-30',0,1],['2026-03-31',0,0],
  ]);
  assert.deepEqual(groups.get('history-day-2026-03-29'),[archived[1],active[0]]);
  assert.deepEqual(groups.get('history-discharge-day-2026-03-29'),[archived[1]]);
  assert.deepEqual(groups.get('history-discharge-day-2026-03-30'),[archived[2]]);
  const snapshot=statisticsSnapshot(x,start,end,archived.length);
  assert.deepEqual(validateStatisticsSnapshot(snapshot,1,end),snapshot);
  assert.deepEqual(activityChart(snapshot).rows[1].values.map(v=>v.fraction),[1,.5]);
  snapshot.timeline[1].discharged++;
  assert.equal(validateStatisticsSnapshot(snapshot,1,end),null);
});

test('month buckets include only the selected interval, even with no admissions or no matching activity',()=>{
  const groups=new Map(), first='2026-01-15', last='2026-04-04';
  const archived=['2026-01-14','2026-01-15','2026-04-04','2026-04-05'].map((day,id)=>({
    id,bed:'B4UI1',cargo:'ictus',admission:'2025-12-30',dischargedAt:day+'T09:00:00Z',
  }));
  const x=calculateStatistics([],archived,first,last,last,groups);
  assert.equal(x.monthly,true);
  assert.deepEqual(x.timeline.map(r=>[r.day,r.total,r.discharged]),[
    ['2026-01',0,1],['2026-02',0,0],['2026-03',0,0],['2026-04',0,1],
  ]);
  assert.deepEqual(groups.get('history-discharge-day-2026-04'),[archived[2]]);
  assert.equal(activityChart(x).rows[0].label,'01/2026');
  const none=calculateStatistics([],[],first,first);
  assert.deepEqual(activityChart(none).rows[0].values.map(v=>v.fraction),[0,0]);
  const missing=calculateStatistics([],[{...archived[0],admission:null}],'',last);
  assert.equal(missing.timeline[0].discharged,1);
  assert.equal(missing.timeline[0].day,'2026-01');
});

test('previous range uses inclusive civil dates across leap years, daylight saving and year boundaries',()=>{
  const range = comparisonPeriod('2026-01-01','2026-01-07');
  assert.deepEqual([range.from,range.to,range.days],['2025-12-25','2025-12-31',7]);
  const leap = comparisonPeriod('2024-03-01','2024-03-01');
  assert.equal(leap.from,'2024-02-29');assert.equal(leap.to,leap.from);
  const earlier=comparisonPeriod('2026-05-01','2026-05-07','2026-03-26');
  assert.equal(earlier.to,'2026-04-01');
  assert.equal(comparisonPeriod('','2026-12-26'),null);
  assert.equal(comparisonPeriod('2026-01-01','2026-01-07','2025-12-26'),null);
  assert.equal(comparisonPeriod('2026-01-01','2026-01-07','2025-02-29'),null);
});

test('comparison uses the original event, admission and stay rules without exporting patient rows',()=>{
  const range=comparisonPeriod('2026-12-20','2026-12-26');
  const previous={id:'old',bed:'B4UI1',cargo:'general',admissionCargo:'ictus',admission:'2026-12-13',
    dischargedAt:'2026-12-18T23:15:00Z',transferEvents:[{stage:'accepted',date:'2026-12-15'}]};
  const archived=[previous,{...previous,id:'next',admission:'2026-12-20',dischargedAt:'2026-12-20T08:30:00Z',transferEvents:[]}];
  const active=[{id:'current',bed:'B4UI1',cargo:'general',admission:'2026-12-23',diagnosis:'DATO DE PRUEBA'}];
  const x=calculateStatistics(active,archived,range.start,range.end);
  const groups=new Map();
  const result=periodComparison(x,active,archived,range,groups);
  const [activity,cargo,transfers]=result.sections.map(s=>s.rows);
  assert.deepEqual(activity.map(r=>[r.value,r.before,r.change,r.percent]),[
    [2,1,'+1','+100 %'],[1,1,'0',''],[0,6,'−6 d','']
  ]);
  assert.equal(cargo[0].before,1);assert.equal(cargo[1].percent,'');
  assert.equal(transfers[1].percent,'−100 %');
  assert.deepEqual(groups.get('previous-history-stay'),[previous]);
  assert.equal(groups.get('previous-history-event-accepted')[0].record,previous);
  assert.doesNotMatch(JSON.stringify(result),/B4UI1|DATO DE PRUEBA/);
  const noData=periodComparison(x,active,archived,comparisonPeriod(range.start,range.end,'2026-11-01'));
  assert.ok(noData.notice);
  assert.ok(noData.sections.every(s=>s.rows.every(r=>r.change==='—' && !r.percent)));
});
