import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateStatistics } from '../src/statistics.js';
import { censusDistributions, chartPercent, pieChartSvg } from '../src/pie-charts.js';
import { makeStatisticsReport, statisticsSnapshot } from '../src/report-model.js';
import { reportDefinition } from '../src/pdf-definition.js';

const active = ['B4UI1','B442.A','UCRI1','UCA1','URPA1','B354.A','A214.A','URG1'].map((bed,i) => ({
  id:'fictional-'+i,bed,cargo:i%2?'general':'ictus',diagnosis:'CASO FICTICIO',admission:'2026-01-01',
}));
const archived = [{id:'archived',bed:'B4UI2',cargo:'ictus',admission:'2026-01-01',dischargedAt:'2026-01-02T12:00:00Z'}];
const calculate = (rows=active, start='2026-01-01',end='2026-01-31') => calculateStatistics(rows,archived,start,end,'2026-12-25');

test('census pies group actual responsibility and physical location independently of historical dates', () => {
  const charts = censusDistributions(calculate());
  assert.deepEqual(charts[0].slices.map(s=>s.count),[4,4]);
  assert.deepEqual(charts[1].slices.map(s=>s.count),[2,6]);
  assert.ok(charts.every(c=>c.total===8 && c.slices.reduce((sum,s)=>sum+s.count,0)===8));
  assert.equal(chartPercent(2,8),'25 %');
  assert.deepEqual(censusDistributions(calculate(active,'2026-12-01','2026-12-25')),charts);
  const census = {cases:Object.fromEntries(active.map(c=>[c.bed,c])),extra:active.slice(2).map(c=>c.bed)};
  const stats = calculate();
  const report = makeStatisticsReport(census,statisticsSnapshot(stats,'2026-01-01','2026-01-31',1));
  assert.deepEqual(report.distributions,charts);
  const def = reportDefinition({kind:'statistics',statistics:statisticsSnapshot(stats,'2026-01-01','2026-01-31',1)},census);
  const pdfCharts=def.content.find(n=>n.columns?.length===2 && n.columns.every(c=>c.stack?.some(n=>n.svg)));
  assert.equal(pdfCharts.columns.length,2);
  assert.equal(pdfCharts.columns[0].stack.find(n=>n.svg).svg,pieChartSvg(charts[0]));
  assert.equal(pdfCharts.columns[1].stack.find(n=>n.svg).svg,pieChartSvg(charts[1]));
});

test('empty census and single-sector charts remain truthful and render without invalid geometry', () => {
  for (const chart of censusDistributions(calculate([]))) {
    assert.equal(chart.total,0);
    assert.match(pieChartSvg(chart),/Sin pacientes/);
    assert.ok(!/NaN|Infinity|100 %/.test(pieChartSvg(chart)));
  }
  assert.equal(chartPercent(0,0),'—');
  const single=censusDistributions(calculate([active[0]]));
  assert.ok(single.every(c=>pieChartSvg(c).includes('<circle')));
  assert.ok(single.every(c=>pieChartSvg(c).includes('100 %')));
  assert.ok(single.every(c=>!pieChartSvg(c).includes('<path')));
  const unknown=censusDistributions(calculate([{...active[0],cargo:null}]))[0];
  assert.equal(unknown.slices.at(-1).label,'Sin cargo registrado');
  assert.equal(unknown.slices.at(-1).count,1);
});
