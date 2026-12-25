// Ejecutar desde la raíz: node --test tests/anticoagulacion-fa-inputs.test.cjs
// Pruebas de regresión de las funciones reales del HTML, sin dependencias externas.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const html = readFileSync(join(__dirname, '../www/utilidades/AnticoagulacionFA.html'), 'utf8');
const extract = (start, end) => {
  const i = html.indexOf(start), j = html.indexOf(end, i);
  assert.ok(i >= 0 && j > i, 'No se encontró el bloque: ' + start);
  return html.slice(i, j);
};
const source = [
  extract('const PATIENT_LIMITS', '/* ===== Parámetros ===== */'),
  extract('function calcCrCl(', '/* ===== Validación ===== */'),
  extract('function checkAndFixContradictions(', "['condObesity','cAge65'"),
  extract('const DRUG_INTERACTIONS', 'function buildClinicalScores'),
  extract('function doseSuggestions(', '/* ===== Zebra por columnas'),
  extract('function clearCalculatedResults(', '/* ===== Eventos ===== */')
].join('\n');

function harness(overrides = {}) {
  const dom = {};
  const get = id => dom[id] ??= {value:'', checked:false, style:{}, textContent:'', innerHTML:'', disabled:false, selectedIndex:0};
  const document = {getElementById:get, querySelector:get};
  const api = new Function('document', 'showToast', 'closeFeedbackForm',
    "const NDASH='—'; let obesityManualOverride=false, renalManualOverride=false, __lastReport=null;\n" +
    source +
    '\nreturn {readPatientInputs,syncPatientInputUnits,validateRequiredInputs,calcCrCl,autoCheckByInputs,checkAndFixContradictions,buildClinicalRules,doseSuggestions,setReport:()=>__lastReport={},getReport:()=>__lastReport};'
  )(document, () => {}, () => {});
  for (const [id,v] of Object.entries({age:80, sex:'M', weight:70, weightUnit:'kg', scr:2, scrUnit:'mgdl', ...overrides})) get(id).value = String(v);
  function result() {
    const p = api.readPatientInputs();
    assert.ok(api.validateRequiredInputs(p));
    const renal = api.calcCrCl(p.age,p.sex,p.weight,p.wUnit,p.scr,p.scrUnit);
    const ctx = {...p,...renal,hasbled:0,special:{}};
    const rules = api.buildClinicalRules(ctx);
    const doses = Object.fromEntries(api.doseSuggestions(ctx,rules.avoid).map(d=>[d.name,d.dose]));
    return {...renal,doses};
  }
  return {api,get,result};
}
const close = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-8, actual+' != '+expected);

for (const [weight, weightUnit] of [[70,'kg'],[154.3234,'lb']]) {
  for (const [scr,scrUnit] of [[2,'mgdl'],[176.8,'umol']]) {
    test('Equivalencia '+weightUnit+'/'+scrUnit, () => {
      const {api,get,result} = harness({weight,weightUnit,scr,scrUnit});
      const r = result();
      close(r.crcl,29.166666666666668);
      close(r.scr_mgdl,2);
      assert.equal(r.doses['Apixabán'],'2.5 mg cada 12 h');
      assert.equal(r.doses['Rivaroxabán'],'15 mg cada 24 h');
      assert.equal(r.doses['Edoxabán'],'30 mg cada 24 h');
      assert.ok(!('Dabigatrán' in r.doses));
      api.autoCheckByInputs();
      assert.equal(get('hRenal').checked,true);
    });
  }
}
for (const [id,value] of [['age',''],['age',10],['age',111],['age',79.5],['sex',''],['weight',0],['weight',401],['scr',0],['scr',-1],['scr',20],['scr','']]) {
  test('Rechazo de '+id+'='+value, () => {
    const {api,get} = harness({[id]:value});
    api.setReport();
    assert.equal(api.validateRequiredInputs(),false);
    assert.ok(get('calcMsg').textContent.length);
    assert.equal(api.getReport(),null);
    assert.equal(get('btnPrint').disabled,true);
    assert.equal(get('btnCopy').disabled,true);
  });
}
for (const [weight,weightUnit] of [[10,'kg'],[400,'kg'],[22.0462,'lb'],[881.848,'lb']]) {
  test('Límite de peso '+weight+' '+weightUnit, () => {
    assert.ok(Number.isFinite(harness({weight,weightUnit}).result().crcl));
  });
}
for (const [scr,scrUnit] of [[0.1,'mgdl'],[15,'mgdl'],[8.84,'umol'],[1326,'umol']]) {
  test('Límite de creatinina '+scr+' '+scrUnit, () => {
    assert.ok(Number.isFinite(harness({scr,scrUnit}).result().crcl));
  });
}
test('Límites de interfaz al cambiar unidades', () => {
  const {api,get} = harness({weightUnit:'lb',scrUnit:'umol'});
  api.syncPatientInputUnits();
  assert.equal(get('weight').min,'22.0462');
  assert.equal(get('weight').max,'881.848');
  assert.equal(get('scr').min,'8.84');
  assert.equal(get('scr').max,'1326');
  get('weightUnit').value='kg'; get('scrUnit').value='mgdl';
  api.syncPatientInputUnits();
  assert.equal(get('weight').min,'10');
  assert.equal(get('scr').min,'0.1');
});
test('Factor femenino', () => {
  close(harness({sex:'F',scr:176.8,scrUnit:'umol'}).result().crcl,29.166666666666668*0.85);
});
test('Peso alto en lb sin recorte', () => {
  const {api,get,result} = harness({age:70,weight:440.924,weightUnit:'lb',scr:1});
  assert.equal(api.readPatientInputs().weightKg,200);
  close(result().crcl,70*200/72);
  api.autoCheckByInputs();
  assert.equal(get('condObesity').checked,true);
});
test('Autorrelleno renal a partir de creatinina válida sin el resto de datos', () => {
  const {api,get} = harness({age:'',sex:'',weight:'',scr:221,scrUnit:'umol'});
  api.autoCheckByInputs();
  assert.equal(get('hRenal').checked,true);
});
test('Creatinina fuera de rango en µmol/L', () => {
  assert.equal(harness({scr:1327,scrUnit:'umol'}).api.validateRequiredInputs(),false);
});
test('Peso fuera de rango en lb', () => {
  assert.equal(harness({weight:882,weightUnit:'lb'}).api.validateRequiredInputs(),false);
});
test('Sintaxis de todos los bloques JavaScript embebidos', () => {
  for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    if (m[1].trim()) assert.doesNotThrow(() => new Function(m[1]));
  }
});
