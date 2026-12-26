import { test } from 'node:test';
import assert from 'node:assert/strict';
import pdfMake from 'pdfmake/build/pdfmake.js';
import fonts from 'pdfmake/build/vfs_fonts.js';
import { reportDefinition } from '../src/pdf-definition.js';
import { calculateStatistics } from '../src/statistics.js';
import { statisticsSnapshot, comparisonPeriod, periodComparison } from '../src/report-model.js';

pdfMake.addVirtualFileSystem(fonts.pdfMake?.vfs || fonts);
const fixture = count => {
  const cases = Array.from({length:count},(_,i)=>({id:'ficticio-'+i,bed:'B4UI'+(i+1),
    cargo:'ictus',diagnosis:'DIAGNÓSTICO FICTICIO '+i,admission:'2026-12-25',unitExit:true}));
  const census={cases:Object.fromEntries(cases.map(c=>[c.bed,c])),extra:[]};
  const history=statisticsSnapshot(calculateStatistics(cases,[],'2026-12-25','2026-12-25'),'2026-12-25','2026-12-25',0);
  return reportDefinition({kind:'statistics',statistics:history},census);
};
const render = doc => new Promise(resolve=>pdfMake.createPdf(doc)._getPages({},resolve));
const lines = page => page.items.filter(item=>item.type==='line').map(item=>({
  text:item.item.inlines.map(inline=>inline.text).join(''),y:item.item.y,
}));
const section = doc => doc.content.find(node=>node.stack?.[0]?.text==='Posible salida de la Unidad de Ictus');

test('PDF moves the whole patient section to the next page when the remaining space is insufficient',async()=>{
  const doc=fixture(2), group=section(doc);
  doc.content=[{canvas:[{type:'rect',x:0,y:0,w:1,h:605,color:'#ffffff'}]},group];
  const pages=await render(doc);
  assert.equal(pages.length,2);
  assert.ok(!lines(pages[0]).some(l=>l.text.includes('Posible salida') || l.text==='Cama'));
  const body=lines(pages[1]);
  for(const text of ['Posible salida de la Unidad de Ictus','Cama','B4UI1','B4UI2'])
    assert.ok(body.some(l=>l.text===text),text);
});

test('PDF tables longer than one page repeat headers and retain every complete patient row',async()=>{
  const doc=fixture(65),group=section(doc);
  doc.content=[{text:'Contenido anterior',margin:[0,0,0,120]},group];
  const pages=await render(doc);
  assert.ok(pages.length>3);
  const contentPages=pages.map(lines);
  assert.ok(!contentPages[0].some(l=>l.text.includes('Posible salida')));
  assert.ok(contentPages[1].some(l=>l.text.includes('Posible salida')));
  for(let i=0;i<65;i++){
    const bed='B4UI'+(i+1);
    const rowPage=contentPages.find(p=>p.some(l=>l.text===bed));
    assert.ok(rowPage,bed);
    assert.ok(rowPage.some(l=>l.text==='Cama'));
    assert.ok(rowPage.some(l=>l.text==='DIAGNÓSTICO FICTICIO '+i));
    assert.equal(contentPages.filter(p=>p.some(l=>l.text===bed)).length,1);
  }
  for(const page of contentPages.slice(1)){
    assert.ok(page.some(l=>/^B4UI\d+$/.test(l.text)),'No heading-only or blank continuation page');
    assert.ok(page.filter(l=>l.y>=98 && l.y<775).every(l=>l.y<760),'Body stays above the footer');
  }
});

test('oversized clinical narratives continue without truncation or a blank initial page',async()=>{
  const history=Array.from({length:260},(_,i)=>'Registro_ficticio_'+String(i).padStart(3,'0')+'.').join(' ');
  const c={id:'ficticio',bed:'B4UI1',cargo:'ictus',diagnosis:'CASO FICTICIO',admission:'2026-12-25',history};
  const doc=reportDefinition({kind:'summary'},{cases:{B4UI1:c}},[c]);
  const group=doc.content.find(n=>n.headlineLevel===2);
  // Reproduce the larger spacing used between patient summaries at a fresh page.
  group.margin=[0,18,0,0];
  doc.content=[group];
  const pages=await render(doc),text=pages.map(lines).map(p=>p.map(l=>l.text).join(' ')).join(' ');
  assert.ok(pages.length>1);
  assert.ok(lines(pages[0]).some(l=>l.text.includes('B4UI1')));
  assert.ok(lines(pages[0]).some(l=>l.text.includes('Registro_ficticio_000.')));
  for(let i=0;i<260;i++) assert.ok(text.includes('Registro_ficticio_'+String(i).padStart(3,'0')+'.'));
});

test('brief A4 reports retain a long last evolution and every pending task across page breaks',async()=>{
  const text=Array.from({length:220},(_,i)=>'Nota_ficticia_'+String(i).padStart(3,'0')+'.').join(' ');
  const c={id:'ficticio',bed:'B4UI1',diagnosis:'CASO FICTICIO',admission:'2026-12-25',focus:'Pendiente final',tasks:[{id:'p',text:'Solicitar EEG',done:false}],evolutions:[{date:'2026-12-25',text}]};
  const doc=reportDefinition({kind:'brief'},{cases:{B4UI1:c}},[c]);
  const rendered=await render(doc),all=rendered.map(lines).map(page=>page.map(l=>l.text).join(' ')).join(' ');
  for(let i=0;i<220;i++) assert.ok(all.includes('Nota_ficticia_'+String(i).padStart(3,'0')+'.'));
  assert.match(all,/Solicitar EEG/);assert.match(all,/Pendiente final/);
});

test('paired activity bars keep dates and both totals together and repeat the legend on long reports',async()=>{
  const start='2026-01-01',end='2026-02-28';
  const archive=[{id:'one',bed:'B4UI1',cargo:'ictus',admission:start,dischargedAt:end+'T08:30:00Z'}];
  const statistics=statisticsSnapshot(calculateStatistics([],archive,start,end),start,end,1);
  const doc=reportDefinition({kind:'statistics',statistics},{cases:{},extra:[]});
  const chart=doc.content.find(n=>n.stack?.[0]?.text==='Ingresos y altas por día');
  assert.ok(chart);
  doc.content=[chart];
  const pages=await render(doc);
  assert.ok(pages.length>1);
  const dates=[];
  for(const page of pages){
    const body=lines(page);
    for(const text of ['Día','Ingresos','Altas']) assert.ok(body.some(l=>l.text===text));
    for(const row of body.filter(l=>/^\d\d\/\d\d\/2026$/.test(l.text))){
      dates.push(row.text);
      const counts=body.filter(l=>l.y===row.y && /^[01]$/.test(l.text)).map(l=>l.text);
      assert.deepEqual(counts,[row.text==='01/01/2026'?'1':'0',row.text==='28/02/2026'?'1':'0']);
    }
  }
  assert.equal(new Set(dates).size,59);
  assert.equal(dates.length,59);
});

test('the optional period comparison fits on one A4 page with the two exact intervals',async()=>{
  const start='2026-12-20',end='2026-12-26';
  const archive=[{id:'one',bed:'B4UI1',cargo:'ictus',admission:'2026-12-15',dischargedAt:end+'T08:30:00Z'}];
  const x=calculateStatistics([],archive,start,end);
  const statistics=statisticsSnapshot(x,start,end,archive.length);
  const comparison=periodComparison(x,[],archive,comparisonPeriod(start,end));
  const doc=reportDefinition({kind:'statistics',statistics,comparison},{cases:{},extra:[]});
  const group=doc.content.find(n=>n.stack?.[0]?.text==='Comparación de periodos · 7 días');
  doc.content=[group];
  const pages=await render(doc);
  assert.equal(pages.length,1);
  const text=lines(pages[0]).map(l=>l.text).join(' ');
  for(const label of ['20/12/2026','26/12/2026','13/12/2026','19/12/2026','Ingresos por cargo','Hitos de traslado','−100 %']) assert.ok(text.includes(label),label);
});

test('daily report prints an empty day or a paginated transfer list without clinical text',async()=>{
  const { makeDailyReport } = await import('../src/report-model.js');
  const at='2026-12-26T14:00:00Z';
  for(const count of [0,4,42]){
    const census={cases:{}};
    for(let i=0;i<count;i++){
      const bed='B'+(300+i)+'.A';
      census.cases[bed]={id:bed,bed,cargo:'general',admission:'2026-12-24',transfer:'managed',
        diagnosis:'PRIVATE',history:'PRIVATE',destination:'Hospital Universitario Virgen de la Victoria (Clínico) · Planta de Neurología',
        transferEvents:i?[{stage:'assessment',date:'2026-12-25'}]:[]};
    }
    const daily=makeDailyReport(census,[],at);
    const pages=(await render(reportDefinition(daily,census))).map(lines);
    assert.equal(pages.length===1,count<=4);
    const text=pages.flat().map(l=>l.text).join(' ');
    assert.doesNotMatch(text,/PRIVATE/);
    if(!count)assert.match(text,/No hay solicitudes pendientes/);
    else {
      assert.match(text,/Sin fecha/);
      assert.match(text,/1 día/);
      for(const page of pages)assert.ok(page.some(l=>l.text==='Cama'));
      for(const bed of Object.keys(census.cases))assert.equal(pages.flat().filter(l=>l.text===bed).length,1);
    }
  }
});
