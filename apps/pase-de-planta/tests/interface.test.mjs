import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import * as mapControls from '../src/map-controls.js';
import * as model from '../src/model.js';
import * as statistics from '../src/statistics.js';
import * as reportModel from '../src/report-model.js';
import * as privacy from '../src/privacy.js';
import { createPageNavigation } from '../src/navigation.js';
import * as pieCharts from '../src/pie-charts.js';
import * as operationalStatistics from '../src/operational-statistics.js';
import * as paseTools from '../src/pase-tools.js';
const turn = () => new Promise(resolve => setImmediate(resolve));

test('standalone UI: synthetic map, notes, reports, statistics, manual and logout', async () => {
  const dom = new JSDOM('<div id="app"></div>', { url: 'https://www.ictusgps.com/www/pase-de-planta/', runScripts: 'outside-only', pretendToBeVisual: true });
  const ctx=dom.getInternalVMContext(), outputs=[], reportSelections=[];
  dom.window.confirm=()=>true;
  Object.defineProperty(dom.window,'crypto',{value:globalThis.crypto});
  Object.defineProperty(dom.window.navigator,'clipboard',{value:{writeText:async text=>outputs.push(['copy',text])}});
  dom.window.HTMLElement.prototype.scrollIntoView=function(){};
  dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  Object.assign(ctx,mapControls,model,statistics,reportModel,privacy,pieCharts,operationalStatistics,paseTools,{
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
  assert.ok($('.bed-notices .transfer-notice svg'));
  assert.equal($('.transfer-notice svg').innerHTML,$('#transferList svg').innerHTML);
  $('#transferList').click();
  assert.equal($('#modal h2').textContent,'Pendientes de traslado');
  $('#close').click();
  $('#area-caption').click();
  assert.equal($('#area-panel').hidden,false);
  $('[data-area="ui"]').click(); $('[data-area="urpa"]').click();
  assert.ok($('#map').textContent.includes('B4UI1'));assert.ok($('#map').textContent.includes('URPA3'));assert.ok(!$('#map').textContent.includes('B442.A'));
  $('#all-areas').click();assert.ok($('#map').textContent.includes('B442.A'));
  $('#area-caption').click();
  const sheet = $('#filter-sheet');
  const filter = selector => sheet.querySelector(selector);
  $('#open-filters').click();
  filter('[data-area="ui"]').click();
  filter('[data-hide]').click();
  filter('[value="ictus"]').click();
  assert.ok($('#map').textContent.includes('B442.A'));
  $('#cancel-filters').click();
  $('#open-filters').click();
  assert.equal(filter('[data-all-areas]').checked,true);
  assert.equal(filter('[data-hide]').checked,false);
  assert.equal(filter('[value="all"]').checked,true);
  filter('[data-area="ui"]').click();
  filter('[data-area="urpa"]').click();
  filter('[data-hide]').click();
  $('#apply-filters').click();
  assert.equal(sheet.open,false);
  assert.equal($('#hide').checked,true);
  assert.equal($('#area-caption').textContent,'2 áreas');
  assert.ok($('#open-filters').classList.contains('filtered'));
  assert.ok($('#map').textContent.includes('B4UI1'));
  assert.ok($('#map').textContent.includes('URPA3'));
  assert.ok(!$('#map').textContent.includes('B442.A'));
  assert.ok(!$('#map').textContent.includes('Sin caso cargado'));
  $('#open-filters').click();
  $('#reset-filters').click();
  assert.equal($('#hide').checked,true);
  $('#apply-filters').click();
  assert.ok($('#map').textContent.includes('B442.A'));
  assert.ok(!$('#open-filters').classList.contains('filtered'));
  $('#bed-search-input').value='b4ui1';
  $('#bed-search-input').dispatchEvent(new dom.window.Event('input',{bubbles:true}));
  assert.ok($('#map').textContent.includes('B4UI1'));assert.ok(!$('#map').textContent.includes('B442.A'));
  $('#bed-search-clear').click();assert.ok($('#map').textContent.includes('B442.A'));
  $('#allSummary').click();assert.ok($('#modal').open);await turn();await turn();
  $('#report-download').click();await turn();await turn();
  assert.equal(outputs.at(-1)[0],'download');assert.equal(outputs.at(-1)[1],'summary.pdf');
  assert.ok(!$('#modal').textContent.includes('Vista previa'));
  $('#summary-layout').value='brief';$('#summary-layout').dispatchEvent(new dom.window.Event('change',{bubbles:true}));await turn();await turn();
  assert.match($('#modal h2').textContent,/Pase breve/);assert.match($('#summary').textContent,/ÚLTIMA EVOLUCIÓN/);
  $('#report-download').click();await turn();await turn();assert.equal(outputs.at(-1)[1],'brief.pdf');
  $('#report-print').click();await turn();await turn();assert.equal(outputs.at(-1)[0],'print');
  ctx.desktopDocuments=()=>false;ctx.sharePdfForPrinting=()=>{outputs.push(['share']);return Promise.resolve('handed-off')};
  $('#report-print').click();assert.equal(outputs.at(-1)[0],'share');await turn();
  assert.equal($('#report-print').textContent,'Imprimir');ctx.desktopDocuments=()=>true;
  // The chosen beds define both report formats, independently of map filters.
  $('#close').click();
  const activeCases=JSON.parse(vm.runInContext('JSON.stringify(Object.values(s.cases).map(c=>({id:c.id,bed:c.bed})))',ctx));
  const emptyBed=vm.runInContext('allBeds(s).find(b=>!s.cases[b])',ctx);
  const pickBeds=async beds=>{
    $('#selectBeds').click();
    assert.equal($('#modal h2').textContent,'Seleccionar mis pacientes');
    $('#modal').querySelectorAll('input[type="checkbox"]').forEach(input=>{input.checked=beds.includes(input.value);});
    $('#save').click();await turn();
  };
  const selectedCases=activeCases.slice(0,2),selectedIds=selectedCases.map(c=>c.id);
  await pickBeds([...selectedCases.map(c=>c.bed),emptyBed]);
  assert.equal($('#clearSelection').disabled,false);
  $('[data-mode="all"]').click();
  $('#bed-search-input').value='no-match-for-map';$('#bed-search-input').dispatchEvent(new dom.window.Event('input',{bubbles:true}));
  $('#allSummary').click();await turn();await turn();
  assert.equal($('#summary-scope').value,'selected');assert.match($('#summary-scope-notice').textContent,/Solo camas seleccionadas.*3 camas seleccionadas.*2 pacientes/);
  $('#copy').click();await turn();
  assert.equal(outputs.at(-1)[1],vm.runInContext('Object.values(s.cases).filter(c=>selected.includes(c.bed)).map(summary).join("\\n\\n══════════════════════════\\n\\n")',ctx));
  $('#report-download').click();await turn();await turn();
  assert.deepEqual(reportSelections.at(-1).caseIds,selectedIds);
  $('#summary-layout').value='brief';$('#summary-layout').dispatchEvent(new dom.window.Event('change',{bubbles:true}));await turn();await turn();
  assert.equal($('#summary-scope').value,'selected');assert.match($('#summary').textContent,/ÚLTIMA EVOLUCIÓN/);
  $('#report-print').click();await turn();await turn();
  assert.equal(reportSelections.at(-1).kind,'brief');assert.deepEqual(reportSelections.at(-1).caseIds,selectedIds);
  $('#summary-scope').value='all';$('#summary-scope').dispatchEvent(new dom.window.Event('change',{bubbles:true}));await turn();await turn();
  assert.equal($('#summary-layout').value,'brief');assert.match($('#summary-scope-notice').textContent,/Todas las camas del servicio/);
  assert.equal(reportSelections.at(-1).caseIds.length,activeCases.length);
  assert.equal(vm.runInContext('selected.length',ctx),3);
  $('#summary-layout').value='full';$('#summary-layout').dispatchEvent(new dom.window.Event('change',{bubbles:true}));await turn();await turn();
  assert.equal($('#summary-scope').value,'all');assert.equal(reportSelections.at(-1).kind,'summary');
  assert.equal(reportSelections.at(-1).caseIds.length,activeCases.length);
  $('#summary-scope').value='selected';$('#summary-scope').dispatchEvent(new dom.window.Event('change',{bubbles:true}));await turn();await turn();
  assert.deepEqual(reportSelections.at(-1).caseIds,selectedIds);
  $('#close').click();$('#bed-search-clear').click();
  await pickBeds([selectedCases[0].bed]);$('#allSummary').click();await turn();await turn();
  assert.ok($('#summary-layout'));assert.equal($('#summary-scope').value,'selected');
  assert.deepEqual(reportSelections.at(-1).caseIds,[selectedIds[0]]);
  $('#summary-layout').value='brief';$('#summary-layout').dispatchEvent(new dom.window.Event('change',{bubbles:true}));await turn();await turn();
  assert.equal(reportSelections.at(-1).kind,'brief');assert.deepEqual(reportSelections.at(-1).caseIds,[selectedIds[0]]);
  $('#close').click();await pickBeds([emptyBed]);$('#allSummary').click();await turn();await turn();
  assert.match($('#summary').textContent,/No hay pacientes/);assert.match($('#summary-scope-notice').textContent,/Solo camas seleccionadas.*0 pacientes/);
  assert.deepEqual(reportSelections.at(-1).caseIds,[]);
  $('#close').click();
  ctx.saveSelectionRequest=async()=>{throw new Error('Fallo simulado de conexión');};
  vm.runInContext('registryApi.put=(...args)=>saveSelectionRequest(...args);demo=false;privacyAccepted=true;',ctx);
  $('#clearSelection').click();await turn();
  assert.equal(vm.runInContext('selected.length',ctx),1);assert.equal($('#clearSelection').disabled,false);
  assert.match($('#status').textContent,/No se pudo borrar la selección/);
  const preferenceWrites=[];ctx.saveSelectionRequest=async(path,body)=>preferenceWrites.push([path,structuredClone(body)]);
  $('#clearSelection').click();await turn();
  assert.deepEqual(preferenceWrites,[['/api/preferences',{selected:[]}]]);
  assert.equal(vm.runInContext('selected.length',ctx),0);assert.equal($('#clearSelection').disabled,true);
  assert.equal($('#status').textContent,'Selección borrada.');
  assert.ok($('[data-mode="all"]').classList.contains('active'));
  vm.runInContext('demo=true;privacyAccepted=false;',ctx);
  $('#allSummary').click();await turn();await turn();
  assert.equal($('#summary-scope'),null);assert.match($('#summary-scope-notice').textContent,/Todas las camas/);
  assert.equal(reportSelections.at(-1).caseIds.length,activeCases.length);
  $('#close').click();await pickBeds([]);assert.ok($('[data-mode="all"]').classList.contains('active'));
  $('#allSummary').click();await turn();await turn();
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
  const currentBed=vm.runInContext('Object.values(s.cases).find(c => c.evolutions?.length).bed',ctx);
  assert.ok(!$('#modal').textContent.includes('Situación y pendientes'));
  $('#edit').click();assert.equal($('#caseform [name="focus"]'),null);$('#cancel').click();
  vm.runInContext('openCase('+JSON.stringify(currentBed)+')',ctx);
  $('#task-panel').open=true;$('#task-text').value='Pendiente ficticio de interfaz';
  $('#task-add-form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await turn();
  assert.match($('#task-panel').textContent,/Pendiente ficticio/);
  assert.match($('#task-panel > summary').textContent,/^Pendientes · /);
  assert.ok(!$('#task-panel').textContent.includes('con casillas'));
  const checkbox=$('#task-open-list [data-task]'),taskId=checkbox.dataset.task;
  const taskSelector='[data-task="'+taskId+'"]';
  checkbox.checked=true;checkbox.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await turn();
  assert.equal($('#task-open-list '+taskSelector),null);
  assert.equal($('#completed-tasks').open,false);
  assert.equal($('#completed-tasks '+taskSelector).checked,true);
  $('#close').click();vm.runInContext('openCase('+JSON.stringify(currentBed)+')',ctx);
  assert.equal($('#task-open-list '+taskSelector),null);
  $('#task-panel').open=true;$('#completed-tasks').open=true;
  const completed=$('#completed-tasks '+taskSelector);
  completed.checked=false;completed.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await turn();
  assert.equal($('#completed-tasks '+taskSelector),null);
  assert.equal($('#task-open-list '+taskSelector).checked,false);
  // A rejected save must not make a pending task disappear or mark it complete.
  const originalChange=ctx.change;ctx.change=()=>{throw new Error('Fallo de guardado de prueba');};
  const rejected=$('#task-open-list '+taskSelector);
  rejected.checked=true;rejected.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await turn();
  assert.equal($('#task-open-list '+taskSelector).checked,false);
  assert.equal($('#completed-tasks '+taskSelector),null);
  ctx.change=originalChange;
  $('#evolve').click();
  $('#eform [name="text"]').value='Borrador antes de cerrar';
  $('#eform [name="text"]').dispatchEvent(new dom.window.Event('input',{bubbles:true}));
  $('#close').click();vm.runInContext('openCase('+JSON.stringify(currentBed)+')',ctx);$('#evolve').click();
  assert.equal($('#eform [name="text"]').value,'Borrador antes de cerrar');
  assert.match($('#draft-status').textContent,/recuperado/);
  $('#eform [name="text"]').value='Nota de prueba de interfaz.';
  $('#esave').click();await turn();
  assert.equal(vm.runInContext("Object.values(s.cases).some(c => c.evolutions?.at(-1)?.text === 'Nota de prueba de interfaz.')",ctx),true);
  assert.equal($('#modal').open,false);
  vm.runInContext('discharge('+JSON.stringify(currentBed)+')',ctx);$('#confirm').click();await turn();
  $('#archive').click();await turn();
  assert.equal($('#secondary-menu'),null);
  const restore=$('[data-restore]');assert.ok(restore);restore.click();
  $('#restore-confirm').click();await turn();assert.ok($('#modal').textContent.includes('Nota de prueba de interfaz.'));
  assert.equal(vm.runInContext('archive.length',ctx),0);
  $('#close').click();$('#help').click();await turn();await turn();
  assert.match($('#modal a').getAttribute('href'),/Manual_Pase_de_Planta.pdf/);
  $('#manual-download').click();await turn();await turn();
  assert.equal(outputs.at(-1)[1],'Manual_Pase_de_Planta.pdf');
  $('#close').click();$('#logout').click();await turn();
  assert.equal(dom.window.sessionStorage.getItem('pase_demo_fictional_v1'),null);
  assert.equal(dom.window.sessionStorage.getItem('pase-evolution-drafts-v1'),null);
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

test('secondary menu preserves role visibility and opens archive, team and administration without writes', async () => {
  const dom = new JSDOM('<div id="app"></div>', {
    url: 'https://www.ictusgps.com/www/pase-de-planta/', runScripts: 'outside-only',
  });
  const ctx = dom.getInternalVMContext(), reads = [], writes = [];
  dom.window.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function() { this.open = false; };
  Object.assign(ctx, mapControls, model, statistics, reportModel, privacy, pieCharts, operationalStatistics, paseTools, {
    createPageNavigation, appVersion: '0.3.4', configured: false, config: {}, TextEncoder, structuredClone,
    auth: { getUser: async () => null, signOut: async () => {} },
    api: {
      get: async path => {
        reads.push(path);
        if (path === '/api/archive') return { data: { items: [], nextToken: null } };
        if (path === '/api/team') return { data: { members: [] } };
        throw new Error('Unexpected read: ' + path);
      },
      post: async path => { writes.push(path); throw new Error('Unexpected write'); },
    },
    disposePdfResources: () => {},
  });
  const source = (await readFile('src/pilot.js', 'utf8')).replace(/^import[\s\S]*?;\n/gm, '');
  try {
    vm.runInContext(source, ctx); await turn();
    const $ = selector => dom.window.document.querySelector(selector);
    $('#demo').click(); await turn();
    assert.equal($('#secondary-menu'), null);
    assert.ok($('.nav-actions > #archive'));
    assert.deepEqual([...$('.nav-selection').querySelectorAll('button')].map(b => b.getAttribute('aria-label')),
      ['Todos', 'Mis pacientes', 'Seleccionar', 'Limpiar']);
    const checkIconControls = () => {
      for (const control of dom.window.document.querySelectorAll('.nav-row > button, .secondary-menu > summary')) {
        assert.ok(control.title);
        assert.equal(control.getAttribute('aria-label'), control.title);
        assert.equal(control.querySelector('svg').getAttribute('aria-hidden'), 'true');
        assert.equal(control.querySelector('svg').getAttribute('focusable'), 'false');
        assert.equal(control.textContent.trim(), '');
      }
    };
    checkIconControls();
    assert.equal($('[data-mode="all"]').getAttribute('aria-pressed'), 'true');
    $('[data-mode="mine"]').click();
    assert.equal($('[data-mode="all"]').getAttribute('aria-pressed'), 'false');
    assert.equal($('[data-mode="mine"]').getAttribute('aria-pressed'), 'true');
    $('[data-mode="all"]').click();
    assert.equal($('#activity24').title, 'Últimas 24 horas');
    assert.equal($('#activityCount'), null);
    assert.equal($('#clearSelection').disabled, true);
    assert.equal($('#clearSelection').hidden, false);
    const selectRole = value => vm.runInContext("demo=false;privacyAccepted=true;privacySession='10000000-0000-4000-8000-000000000001';user={userId:'test-member'};role=" + JSON.stringify(value) + ';draw()', ctx);
    selectRole('staff');
    checkIconControls();
    assert.equal($('#team'), null); assert.equal($('#resetRegistry'), null);
    assert.equal($('#secondary-menu'), null);
    assert.ok($('.nav-actions > #archive'));
    assert.deepEqual([...$('.nav-actions').children].map(el => el.id), ['activity24', 'stats', 'openDemo', 'archive']);
    $('#archive').click(); await turn();
    assert.equal($('#modal h2').textContent, 'Archivo de altas');
    assert.ok(reads.includes('/api/archive')); $('#close').click();
    selectRole('admin');
    checkIconControls();
    assert.equal($('#secondary-menu > summary').title, 'Opciones');
    assert.ok($('#secondary-menu #team')); assert.equal($('#resetRegistry'), null);
    assert.deepEqual([...$('.nav-actions').children].map(el => el.id), ['activity24', 'stats', 'openDemo', 'secondary-menu']);
    $('#secondary-menu > summary').click();
    assert.equal($('#secondary-menu').open, true);
    $('#metrics').click(); assert.equal($('#secondary-menu').open, false);
    $('#secondary-menu > summary').click();
    dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal($('#secondary-menu').open, false);
    assert.equal(dom.window.document.activeElement, $('#secondary-menu > summary'));
    $('#secondary-menu > summary').click(); $('#team').click(); await turn();
    assert.equal($('#secondary-menu').open, false);
    assert.equal($('#modal h2').textContent, 'Equipo del servicio');
    assert.ok(reads.includes('/api/team')); $('#close').click();
    selectRole('owner');
    checkIconControls();
    assert.deepEqual([...$('#secondary-menu').querySelectorAll('button')].map(b => b.textContent),
      ['Archivo', 'Equipo', 'Registro']);
    $('#secondary-menu > summary').click(); $('#resetRegistry').click();
    assert.equal($('#secondary-menu').open, false);
    assert.match($('#modal h2').textContent, /Administrar registro/);
    $('#cancelReset').click(); assert.equal($('#modal').open, false);
    assert.deepEqual(writes, []);
  } finally { dom.window.close(); }
});
