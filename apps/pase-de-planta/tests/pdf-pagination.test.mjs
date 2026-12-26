import { readFileSync } from 'node:fs';
import { chartBuckets, statisticsFonts } from '../src/statistics-pdf.js';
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
test('general A4 export always has three pages and no bed-level or clinical content',async()=>{
  for (const n of [0,2,65]) {
    const doc=fixture(n);
    const pages=await render(doc);
    assert.equal(pages.length,3);
    const body=pages.map(p=>lines(p).map(l=>l.text).join(' '));
    assert.match(body[0],/Actividad asistencial/);
    assert.match(body[1],/Censo y ocupación/);
    assert.match(body[2],/Traslados y demoras/);
    assert.doesNotMatch(body.join(' '),/B4UI|DIAGNÓSTICO|NaN|Infinity|undefined/);
    assert.ok(body.every((p,i)=>p.includes('0'+(i+1)+' / 03')));
    if(n===65)assert.match(body[1],/supera la dotación asignada en 37/);
  }
});

function renderBranded(selection,census) {
  const read=name=>readFileSync(new URL('../public/resources/'+name,import.meta.url),'base64');
  const vfs=Object.fromEntries(Object.values(statisticsFonts).flatMap(f=>Object.values(f)).map(n=>[n,read('estadisticas/'+n)]));
  const doc=reportDefinition(selection,census,[],true,'data:image/png;base64,'+read('cama-192.png'),{
    authorImage:'data:image/jpeg;base64,'+read('rafael.jpg'),
    hospitalImage:'data:image/png;base64,'+read('HRU_Malaga_blanco.png')});
  return new Promise(resolve=>pdfMake.createPdf(doc,null,statisticsFonts,vfs)._getPages({},resolve));
}

test('daily pages repeat the statistics header and footer with the actual page count',async()=>{
  const {makeDailyReport}=await import('../src/report-model.js');
  for(const count of [0,62]){
    const census={cases:{}};
    for(let i=0;i<count;i++){
      const bed='A'+(300+i)+'.A';
      census.cases[bed]={id:bed,bed,cargo:'general',admission:'2026-12-25',dischargeForecast:true};
    }
    const pages=await renderBranded(makeDailyReport(census,[],'2026-12-26T14:00:00Z'),census);
    assert.equal(pages.length===1,count===0);
    for(const [i,page] of pages.entries()){
      assert.equal(page.items.filter(item=>item.type==='image').length,3);
      const rows=lines(page);
      const header=rows.filter(l=>l.y<135).map(l=>l.text);
      const footer=rows.filter(l=>l.y>789).map(l=>l.text);
      assert.ok(header.includes('Pase de Planta') && header.includes('Servicio de Neurología'));
      assert.ok(header.includes('Informe diario') && header.includes('DATOS FICTICIOS'));
      assert.match(header.join(' '),/15:00 h del 26 de diciembre de 2026/);
      assert.ok(footer.includes('Rafael Bustamante Toledo'));
      assert.ok(footer.includes(String(i+1).padStart(2,'0')+' / '+String(pages.length).padStart(2,'0')));
      assert.ok(rows.every(l=>l.y<780 || (l.y>795 && l.y<830)));
    }
  }
});

test('the published Inter and Manrope fonts render all three branded pages with the real header assets',async()=>{
  const stats=calculateStatistics([],[],'2026-01-01','2026-01-07');
  const pages=await renderBranded({kind:'statistics',statistics:statisticsSnapshot(stats,'2026-01-01','2026-01-07',0)},
    {cases:{},extra:[]});
  assert.equal(pages.length,3);
  for(const p of pages){
    assert.equal(p.items.filter(i=>i.type==='image').length,3);
    assert.ok(lines(p).some(l=>l.text==='DATOS FICTICIOS'));
    assert.ok(lines(p).every(l=>l.y>0 && l.y<830));
  }
});

test('filtered A4 summaries identify the visible subset and preserve map order in both formats',async()=>{
  const example = bed => ({bed,diagnosis:'CASO FICTICIO',admission:'2026-12-25',cargo:'ictus'});
  const cases = {URPA3:example('URPA3'),B4UI1:example('B4UI1'),B443:example('B443')};
  for (const kind of ['summary','brief']) {
    const doc = reportDefinition({kind,scope:'visible'},{cases},[cases.B4UI1,cases.URPA3]);
    const text = (await render(doc)).flatMap(lines).map(line=>line.text).join(' ');
    assert.match(text,/Pacientes visibles en el mapa · 2 pacientes/);
    assert.doesNotMatch(text,/del servicio|B443/);
    assert.match(text,/B4UI1.*URPA3/);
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

test('long activity series preserve all admissions and discharges within three pages',async()=>{
  for(const [start,end] of [['2026-01-01','2026-02-28'],['2024-01-01','2026-12-26']]){
    const archive=[{id:'one',bed:'B4UI1',cargo:'ictus',admission:start,dischargedAt:end+'T08:30:00Z'}];
    const statistics=statisticsSnapshot(calculateStatistics([],archive,start,end),start,end,1);
    const {rows}=chartBuckets(statistics);
    assert.ok(rows.length<=10);
    assert.equal(rows[0].total,1);
    assert.equal(rows.at(-1).discharged,1);
    assert.equal(rows.reduce((n,x)=>n+x.total+x.discharged,0),2);
    const doc=reportDefinition({kind:'statistics',statistics},{cases:{},extra:[]});
    const pages=await render(doc);
    assert.equal(pages.length,3);
    const values=lines(pages[0]).map(l=>l.text);
    for(const row of rows)assert.ok(values.includes(row.label));
  }
});

test('period comparison spans the executive summary and transfer page with exact dates',async()=>{
  const start='2026-12-20',end='2026-12-26';
  const archive=[{id:'one',bed:'B4UI1',cargo:'ictus',admission:'2026-12-15',dischargedAt:end+'T08:30:00Z'}];
  const x=calculateStatistics([],archive,start,end);
  const statistics=statisticsSnapshot(x,start,end,archive.length);
  const comparison=periodComparison(x,[],archive,comparisonPeriod(start,end));
  const doc=reportDefinition({kind:'statistics',statistics,comparison},{cases:{},extra:[]});
  const pages=await render(doc);
  assert.equal(pages.length,3);
  const text=pages.map(p=>lines(p).map(l=>l.text).join(' '));
  for(const label of ['20/12/2026','26/12/2026','13/12/2026','19/12/2026','Actividad de traslados'])assert.ok(text[2].includes(label),label);
  for(const label of ['Ingresos por cargo','−100 %','20–26 dic','13–19 dic'])assert.ok(text[0].includes(label),label);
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
    assert.match(text,/No hay altas previstas/);
    if(!count)assert.match(text,/No hay solicitudes pendientes/);
    else {
      assert.match(text,/Sin fecha/);
      assert.match(text,/1 día/);
      for(const page of pages)assert.ok(page.some(l=>l.text==='Cama'));
      for(const bed of Object.keys(census.cases))assert.equal(pages.flat().filter(l=>l.text===bed).length,1);
    }
  }
});

test('daily forecast table follows transfers and repeats its title and labels with each group of beds',async()=>{
  const { makeDailyReport } = await import('../src/report-model.js');
  for (const [transfers, forecasts] of [[4,5],[12,3],[0,62]]) {
    const census={cases:{}};
    for(let i=0;i<transfers+forecasts;i++){
      const forecast=i>=transfers;
      const bed=(forecast?'A':'B')+(300+i)+'.A';
      census.cases[bed]={id:bed,bed,cargo:'general',admission:'2026-12-25',diagnosis:'PRIVATE',
        transfer:forecast?'none':'managed',destination:'Destino',dischargeForecast:forecast};
    }
    const daily=makeDailyReport(census,[],'2026-12-26T14:00:00Z');
    const pages=(await render(reportDefinition(daily,census))).map(lines);
    assert.equal(pages.length===1,transfers===4);
    const beds=[];
    for(const [index,page] of pages.entries()){
      const rows=page.map(l=>l.text);
      const onPage=rows.filter(t=>/^A\d+\.A$/.test(t));
      assert.equal(rows.filter(t=>t==='Altas previstas').length,(index===0?3:0)+(onPage.length?1:0));
      if(onPage.length) {
        assert.ok(rows.includes('Estancia') && rows.includes('Cama') && rows.includes('1 día'));
        assert.ok(rows.lastIndexOf('Altas previstas') < rows.indexOf(onPage[0]));
      }
      assert.doesNotMatch(rows.join(' '),/PRIVATE/);
      beds.push(...onPage);
    }
    assert.deepEqual(beds,daily.forecastRows.map(f=>f.bed));
  }
});

test('collective reports reuse branding and keep every note across long and short records',async()=>{
  const read = file => readFileSync(new URL('../public/resources/'+file,import.meta.url),'base64');
  const icon = 'data:image/png;base64,'+read('cama-192.png');
  const authorImage = 'data:image/jpeg;base64,'+read('rafael.jpg');
  const cases = Array.from({length:16},(_,i)=>({
    bed:'B'+(400+i)+'.A', diagnosis:'PRUEBA', cargo:'ictus', admission:'2026-12-25',
    history:i===0?'Texto de prueba.\n'.repeat(120)+'FinHistoria':'Caso ficticio.',
    evolutions:Array.from({length:4},(_,j)=>({
      actor:'Prueba',date:'2026-12-25',at:'2026-12-25T10:0'+j+':00Z',
      text:('Evolución de prueba.\n').repeat(i===1 && j===3 ? 100 : 3)+'Nota_'+i+'_'+j+'!'
    })),
  }));
  for (const kind of ['summary','brief']) {
    const doc = reportDefinition({kind},null,cases,true,icon,{authorImage});
    assert.equal(doc.pageBreakBefore, undefined);
    assert.deepEqual(Object.keys(doc.images),['appIcon','portrait']);
    const pages = await render(doc);
    assert.ok(pages.length > 1);
    const text=pages.flatMap(lines).map(l=>l.text).join(' ');
    if (kind==='summary') assert.match(text,/FinHistoria/);
    for(const [i,c] of cases.entries()){
      assert.ok(text.includes(c.bed));
      for(let j=kind==='brief'?3:0;j<4;j++) assert.ok(text.includes('Nota_'+i+'_'+j+'!'));
    }
  }
});
