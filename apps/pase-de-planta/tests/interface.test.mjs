import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import * as model from '../src/model.js';
import * as statistics from '../src/statistics.js';
import * as reportModel from '../src/report-model.js';
import * as privacy from '../src/privacy.js';
import { createPageNavigation } from '../src/navigation.js';
import * as pieCharts from '../src/pie-charts.js';
import * as operationalStatistics from '../src/operational-statistics.js';
const turn = () => new Promise(resolve => setImmediate(resolve));

test('standalone UI: synthetic map, notes, reports, statistics, manual and logout', async () => {
  const dom = new JSDOM('<div id="app"></div>', { url: 'https://www.ictusgps.com/www/pase-de-planta/', runScripts: 'outside-only', pretendToBeVisual: true });
  const ctx=dom.getInternalVMContext(), outputs=[], reportSelections=[];
  Object.defineProperty(dom.window,'crypto',{value:globalThis.crypto});
  Object.defineProperty(dom.window.navigator,'clipboard',{value:{writeText:async text=>outputs.push(['copy',text])}});
  dom.window.HTMLElement.prototype.scrollIntoView=function(){};
  dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  Object.assign(ctx,model,statistics,reportModel,privacy,pieCharts,operationalStatistics,{
    createPageNavigation,
    appVersion:'0.1.0',configured:false,config:{},TextEncoder,structuredClone,
    api:{get:async()=>{throw new Error('Demo must not query server');}},
    auth:{getUser:async()=>null,signOut:async()=>{}},
    desktopDocuments:()=>true,disposePdfResources:()=>{},
    downloadPdfFile:(blob,filename)=>outputs.push(['download',filename]),
    printPdfFile:async()=>outputs.push(['print']),
    decodePdfFile:()=>{},sharePdfForPrinting:async()=> 'handed-off',loadManualPdf:async()=>new Blob(['%PDF-test']),
    generateReportPdf:async selection=>{reportSelections.push(structuredClone(selection));return {blob:new Blob(['%PDF-test']),filename:selection.kind+'.pdf'};},
  });
  const src=(await readFile('src/pilot.js','utf8')).replace(/^import[\s\S]*?;\n/gm,'');
  vm.runInContext(src,ctx);await turn();
  const $=selector=>dom.window.document.querySelector(selector);
  assert.match($('#app').textContent,/conexión del registro compartido está pendiente/);
  assert.equal($('#signin'),null);
  $('#demo').click();await turn();
  assert.equal($('.privacy-banner'),null);
  assert.equal($('.registry-notice'),null);
  assert.ok(!$('#app').textContent.includes('No introducir datos identificativos'));
  assert.ok($('#map').textContent.includes('B4UI1'));
  $('[data-area="ui"]').click(); $('[data-area="urpa"]').click();
  assert.ok($('#map').textContent.includes('B4UI1'));assert.ok($('#map').textContent.includes('URPA3'));assert.ok(!$('#map').textContent.includes('B442.A'));
  $('#all-areas').click();assert.ok($('#map').textContent.includes('B442.A'));
  $('#allSummary').click();assert.ok($('#modal').open);await turn();await turn();
  $('#report-download').click();await turn();await turn();
  assert.equal(outputs.at(-1)[0],'download');assert.equal(outputs.at(-1)[1],'summary.pdf');
  assert.ok(!$('#modal').textContent.includes('Vista previa'));
  $('#report-print').click();await turn();await turn();assert.equal(outputs.at(-1)[0],'print');
  ctx.desktopDocuments=()=>false;ctx.sharePdfForPrinting=()=>{outputs.push(['share']);return Promise.resolve('handed-off')};
  $('#report-print').click();assert.equal(outputs.at(-1)[0],'share');await turn();
  assert.equal($('#report-print').textContent,'Imprimir');ctx.desktopDocuments=()=>true;
  $('#close').click();$('#stats').click();await turn();
  assert.equal($('#stats-content').querySelectorAll('figure.stat-pie').length,2);
  assert.equal($('#stats-content').querySelectorAll('figure.stat-pie svg[role="img"]').length,2);
  assert.match($('[data-chart="cargo"]').textContent,/Neurología General/);
  assert.match($('[data-chart="location"]').textContent,/Ectópicos y Urgencias/);
  assert.ok($('[data-indicator="occupancy"]').textContent.includes('Total de áreas propias'));
  assert.ok($('[data-indicator="service-occupancy"]').textContent.includes('28 / 28'));
  assert.ok($('[data-indicator="service-occupancy"]').textContent.includes('100 %'));
  assert.ok($('[data-indicator="service-occupancy"]').textContent.includes('Sin exceso sobre la dotación'));
  assert.ok($('[data-indicator="prolonged"]').textContent.includes('Más de 30 días'));
  assert.ok($('[data-indicator="delays"]').textContent.includes('Casos > 2 d'));
  $('#indicator-settings [name="stay1"]').value='7';
  $('#indicator-settings').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  assert.match($('#indicator-error').textContent,/crecientes/);
  [5,10,20].forEach((n,i)=>{$('#indicator-settings [name="stay'+i+'"]').value=n;});
  $('#indicator-settings [name="delay"]').value='4';
  $('#indicator-settings').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  assert.ok($('[data-indicator="prolonged"]').textContent.includes('Más de 20 días'));
  assert.ok($('[data-indicator="delays"]').textContent.includes('Casos > 4 d'));
  assert.deepEqual(JSON.parse(dom.window.localStorage.getItem('pase-statistics-indicators-v1')),{stayThresholds:[5,10,20],delayThreshold:4});
  await turn();await turn();
  assert.equal($('#stats-download').disabled,false);
  assert.equal($('.registry-notice'),null);assert.equal($('.privacy-banner'),null);
  $('#stats-download').click();await turn();await turn();assert.equal(outputs.at(-1)[1],'statistics.pdf');
  assert.deepEqual(reportSelections.at(-1).indicators,{stayThresholds:[5,10,20],delayThreshold:4});
  $('#indicator-defaults').click();
  assert.ok($('[data-indicator="prolonged"]').textContent.includes('Más de 30 días'));
  const returned = new Promise(resolve => dom.window.addEventListener('popstate',resolve,{once:true}));
  $('#stats-back').click();await returned;assert.ok($('#map'));
  $('#activity24').click();await turn();await turn();
  $('#report-download').click();await turn();await turn();assert.equal(outputs.at(-1)[1],'activity.pdf');
  $('#close').click();
  vm.runInContext("openCase(Object.values(s.cases).find(c => c.evolutions?.length).bed)",ctx);
  const copy=$('[data-copy-evolution]');assert.ok(copy);copy.click();await turn();
  assert.ok(copy.classList.contains('copied'));assert.equal(outputs.at(-1)[0],'copy');
  $('#evolve').click();
  $('#eform [name="text"]').value='Nota de prueba de interfaz.';
  $('#esave').click();await turn();
  assert.equal(vm.runInContext("Object.values(s.cases).some(c => c.evolutions?.at(-1)?.text === 'Nota de prueba de interfaz.')",ctx),true);
  assert.equal($('#modal').open,false);
  $('#close').click();$('#help').click();await turn();await turn();
  assert.match($('#modal a').getAttribute('href'),/Manual_Pase_de_Planta.pdf/);
  $('#manual-download').click();await turn();await turn();
  assert.equal(outputs.at(-1)[1],'Manual_Pase_de_Planta.pdf');
  $('#close').click();$('#logout').click();await turn();
  assert.equal(dom.window.sessionStorage.getItem('pase_demo_fictional_v1'),null);
  assert.ok($('#demo'));
  assert.equal($('.privacy-banner'),null);
  assert.ok($('.intro-heading h1'));
  assert.equal($('.intro-tagline').previousElementSibling.className,'intro-heading');
  vm.runInContext("user={userId:'owner'};role='owner';privacyScreen()",ctx);
  assert.match($('.privacy-check').textContent,/no introducir datos identificativos/);
  assert.ok(!$('.privacy-check').textContent.includes('ficticios'));
  assert.equal($('#privacy-accept').disabled,true);$('#privacy-check').click();assert.equal($('#privacy-accept').disabled,false);
  dom.window.close();
});
