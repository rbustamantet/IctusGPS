import { makeSummaryReport, makeBriefReport, makeActivityReport, makeStatisticsReport, reportDateTime } from './report-model.js';
import { displayDate } from './model.js';
import { dailyLayout, statisticsDefinition } from './statistics-pdf.js';

const blue = '#123b77', ink = '#193246', pale = '#edf3fa', line = '#cedbe8';
// Keep a section together when it fits on a sheet. Oversized sections remain
// breakable, so long tables and clinical narratives never lose content.
const section = (title, ...body) => ({
  headlineLevel: 2, margin: [0, 13, 0, 0],
  stack: [{ text: title, style: 'section', margin: [0, 0, 0, 7] }, ...body.flat()],
});
function sectionPageBreak(node, following) {
  if (node.headlineLevel === 2 && node.pageNumbers.length > 1)
    // Allow the spacing above a section already starting at the page top.
    return node.startPosition.top > 98 + 20;
  return node.headlineLevel === 1 && following.length === 0;
}
// pdfmake cannot split an unbreakable block taller than a page. Group only
// short blocks, allowing for explicit line breaks and narrow brief columns.
function keepCompact(node, columns = 1) {
  const capacity = 40 / columns;
  const lines = item => {
    if (item.columns) return Math.max(...item.columns.map(lines));
    if (item.stack) return item.stack.reduce((sum, child) => sum + lines(child), 0);
    return String(item.text || '').split(/\r\n?|\n|\u2028|\u2029/).reduce(
      (count, line) => count + 1 + Math.floor(line.length / capacity), 0);
  };
  if (lines(node) <= 21) node.unbreakable = true;
  return node;
}
const empty = text => ({ text: text || 'Sin registros.', color: '#60758a', margin: [0, 3, 0, 6] });
const table = (headers, rows, widths, verticalPadding = 7) => rows.length ? ({
  table: { headerRows: 1, keepWithHeaderRows: 1, dontBreakRows: true, widths: widths || headers.map(() => '*'), body: [
    headers.map(text => ({ text, bold: true, color: 'white', fillColor: blue })),
    ...rows.map((row, i) => row.map(value => ({ text: String(value ?? '—'), fillColor: i % 2 ? 'white' : pale }))),
  ] }, layout: { hLineWidth: () => .35, vLineWidth: () => 0, hLineColor: () => line,
    paddingLeft: () => 7, paddingRight: () => 7, paddingTop: () => verticalPadding, paddingBottom: () => verticalPadding },
  margin: [0, 2, 0, 8], fontSize: 8.5,
}) : empty();
function dailyContent(r) {
  const cards = [
    ['Ingresados', r.active, blue], ['Ingresos de hoy', r.admissions, '#2467a4'],
    ['Traslados pendientes', r.transfers.length, '#905512'], ['Altas previstas', r.forecast, '#08735d'],
  ];
  const note = text => ({ text, color: '#49637a', fontSize: 8.5, margin: [0, 0, 0, 4] });
  const dailyTable = (headers, rows, widths) => table(headers, rows, widths, 3);
  const duration = days => days === null ? '—' : days + (days === 1 ? ' día' : ' días');
  const breakdown = (label, rows) => dailyTable(
    [label, 'Ingresados', 'Ingresos de hoy', 'Altas previstas'], rows, ['*', 78, 90, 84]);
  const transferTable = r.transfers.length ? dailyTable(
    ['Cama', 'Destino solicitado', 'Estado', 'Solicitud', 'Demora'],
    r.transfers.map(t => [t.bed, t.destination, t.status, t.requested ? displayDate(t.requested) : 'Sin fecha',
      duration(t.days)]),
    [52, '*', 100, 58, 46]) : empty('No hay solicitudes pendientes.');
  const forecastTitle = { text: 'Altas previstas', style: 'section', margin: [0, 10, 0, 6] };
  let forecastTable;
  if (r.forecastRows.length) {
    forecastTable = dailyTable(
      ['Cama', 'Cargo', 'Ubicación', 'Ingreso', 'Estancia'],
      r.forecastRows.map(f => [f.bed, f.cargo, f.location, displayDate(f.admission), duration(f.days)]),
      [52, 100, '*', 58, 46]);
    // Keep the title, column labels and first bed together, even after a long transfer list.
    forecastTable.table.body.unshift([{ ...forecastTitle, colSpan: 5, margin: [-7, 7, 0, 3] }, {}, {}, {}, {}]);
    forecastTable.table.headerRows = 2;
    forecastTable.layout.hLineWidth = i => i === 0 ? 0 : .35;
  } else {
    forecastTable = { unbreakable: true, stack: [forecastTitle, empty('No hay altas previstas.')] };
  }
  return [
    { columns: cards.map(([label, count, color]) => ({
      width: '*', table: { widths: ['*'], body: [[{ fillColor: pale, margin: [5, 6, 4, 6], stack: [
        { text: label, color: ink, fontSize: 9, bold: true },
        { text: String(count), color, fontSize: 21, bold: true, margin: [0, 2, 0, 0] },
      ] }]] }, layout: 'noBorders',
    })), columnGap: 7, margin: [0, 6, 0, 4] },
    section('Censo, ingresos y altas previstas',
      breakdown('Por cargo', r.byCargo), breakdown('Por ubicación', r.byArea),
      note('Los ingresos de hoy se agrupan por cargo y ubicación al ingreso, incluso si el paciente ya ha recibido el alta. Las altas previstas excluyen las salidas de la Unidad de Ictus sin alta hospitalaria.'),
      ...(r.legacy ? [note('Se usa el último dato disponible cuando falta el cargo o la ubicación de origen. Casos afectados · ' + r.legacy + '.')] : [])),
    { text: 'Traslados pendientes', style: 'section', headlineLevel: 1, margin: [0, 10, 0, 6] },
    ...(r.transfers.length ? [note('Demora en días naturales desde la solicitud vigente, de mayor a menor.')] : []),
    transferTable,
    forecastTable,
  ];
}

export function reportDefinition(selection, census, cases = [], demo = false, icon = null, brand = {}) {
  if (selection.kind === 'statistics') {
    const report = makeStatisticsReport(census, selection.statistics, undefined, selection.indicators);
    return statisticsDefinition(report, selection.comparison, demo, icon, brand);
  }
  if (selection.kind === 'daily') {
    return {
      ...dailyLayout(selection,demo,icon,brand),
      content: [{stack:dailyContent(selection),lineHeight:1.15}],
      styles: {section:{fontSize:12,bold:true,color:blue}},
    };
  }
  const report = selection.kind === 'summary' ? makeSummaryReport(cases)
    : selection.kind === 'brief' ? makeBriefReport(cases)
    : selection.kind === 'activity' ? makeActivityReport(census) : null;
  if (!report) throw new Error('Tipo de documento no válido.');
  if (selection.scope === 'visible') {
    report.title = report.kind === 'brief' ? 'Pase breve' : 'Resumen clínico';
    report.subtitle = 'Pacientes visibles en el mapa · ' + cases.length + (cases.length === 1 ? ' paciente' : ' pacientes');
  }
  const collective = report.cases?.length > 1;
  const content = [
    { text: report.title, style: 'title' },
    { text: report.subtitle, color: '#556e84', margin: [0, 0, 0, 9] },
    { text: 'Generado: ' + reportDateTime(report.generatedAt), fontSize: 8, color: '#516a80', margin: [0, 0, 0, 12] },
    ...(demo ? [{text:'DEMOSTRACIÓN LOCAL · CASOS FICTICIOS',fontSize:8,color:'#516a80',margin:[0,0,0,12]}] : []),
  ];
  if (report.kind === 'brief') {
    if (!report.cases.length) content.push(empty('No hay casos seleccionados.'));
    for (const c of report.cases) content.push({headlineLevel:2,margin:[0,13,0,9],stack:[
      {text:c.bed+' · '+c.diagnosis,style:'section',margin:[0,0,0,8]},
      {columns:[
        {width:'*',stack:[{text:'Última evolución',bold:true,color:blue,fontSize:9,margin:[0,0,0,5]},{text:c.evolution,fontSize:8.5}]},
        {width:'*',stack:[{text:'Pendientes',bold:true,color:blue,fontSize:9,margin:[0,0,0,5]},{text:c.focus,fontSize:8.5}]},
      ],columnGap:20},
    ]});
  } else if (report.kind === 'summary') {
    if (!report.cases.length) content.push(empty('No hay casos seleccionados.'));
    for (const [i, c] of report.cases.entries()) {
      content.push({ headlineLevel: 2, margin: [0, i ? 18 : 13, 0, 0], stack: [
        { text: c.bed + ' · ' + c.diagnosis, style: 'section', margin: [0, 0, 0, 5] },
        { text: c.meta, fontSize: 8.5, color: '#556e84', margin: [0, 0, 0, 6] },
        ...(c.notices.length ? [{ text: c.notices.join(' · '), bold: true, color: '#8b590b', margin: [0, 0, 0, 6] }] : []),
        { text: 'Historia clínica', style: 'section', margin: [0, 13, 0, 7] }, { text: c.history },
      ] }, section('Pendientes', { text: c.focus }),
        section('Traslado', { text: c.transfer }),
        section('Evoluciones', c.evolutions.length ? c.evolutions.map((n, index) => ({ headlineLevel: index ? 2 : undefined, margin: [0, 5, 0, 0], stack: [
          { text: n.date + ' · ' + n.time + ' · ' + n.actor, bold: true, fontSize: 8.5, margin: [0, 0, 0, 4] },
          { text: n.text, margin: [0, 0, 0, 7] },
        ] })) : empty('Sin evoluciones registradas.')));
    }
  } else if (report.kind === 'activity') {
    content.push({ text: report.count + ' operaciones registradas', bold: true });
    report.notices.forEach(text => content.push({ text, color: '#8b590b', margin: [0, 5, 0, 5] }));
    for (const group of report.groups) content.push(section(group.title,
      table(['Fecha y hora', 'Cama', 'Actividad'], group.rows.map(r => [r.at, r.bed,
        r.diagnosis + '\n' + [r.detail, r.actor].filter(Boolean).join(' · ')]), [96, 65, '*'])));
  }
  if (collective) {
    for (const block of content) {
      if (block.headlineLevel !== 2) continue;
      if (report.kind === 'brief') keepCompact(block, 2);
      else if (block.stack[1]?.stack) {
        // Keep the Evoluciones heading with the first note, never with the whole history.
        const [title, first, ...others] = block.stack;
        block.stack = [keepCompact({stack:[title, first]}), ...others.map(note => keepCompact(note))];
      } else if (!keepCompact(block).unbreakable && block.stack.length > 2) {
        // A long history can span pages. Keep the bed, diagnosis and metadata together.
        const history = block.stack.pop();
        block.stack = [keepCompact({stack: block.stack}), history];
      }
    }
  }
  return {
    info: { title: report.title + ' · Pase de Planta', author: 'Rafael Bustamante Toledo', subject: demo ? 'Casos ficticios de demostración' : 'Registro de Neurología' },
    // Named images are embedded once, even when pdfmake reflows the document.
    images: { ...(icon ? { appIcon: icon } : {}), ...(brand.authorImage ? { portrait: brand.authorImage } : {}) },
    pageSize: 'A4', pageMargins: [43, 98, 43, 67], compress: true,
    defaultStyle: { font: 'Roboto', fontSize: 9.5, lineHeight: 1.22, color: ink },
    styles: { title: { fontSize: 22, bold: true, color: blue, margin: [0, 0, 0, 8] },
      section: { fontSize: 12, bold: true, color: blue } },
    header: () => ({ stack: [
      { canvas: [{ type: 'rect', x: 0, y: 0, w: 595.28, h: 72, color: blue }] },
      { columns: [icon ? { width: 52, stack: [{ image: 'appIcon', width: 38, height: 38 }] } :
          { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="38" height="38"><path d="M4 31V8M34 31V16H15V25H4M34 25H4M8 16H13V24H8Z" fill="none" stroke="white" stroke-width="2"/></svg>', width: 38, margin: [0, 0, 14, 0] },
        { stack: [{ text: 'Pase de Planta', color: 'white', bold: true, fontSize: 15 },
          { text: 'Hospital Regional Universitario de Málaga · Neurología', color: '#e2edfb', fontSize: 9, margin: [0, 4, 0, 0] }], width: '*' },
      ], absolutePosition: { x: 43, y: 17 } },
    ] }),
    footer: (page, total) => ({ stack: [
      {canvas:[{type:'rect',x:0,y:0,w:595.28,h:67,color:'#122f53'}]},
      {table:{widths:[245,61.28,245],body:[[
        {columns:[...(brand.authorImage ? [{image:'portrait',width:28,height:28}] : []),
          {stack:[{text:'Rafael Bustamante Toledo',bold:true,fontSize:8.2,color:'white'},
            {text:'Neurólogo vascular · Desarrollador de apps médicas',fontSize:6.8,color:'#bed0e5',margin:[0,4,0,0]}],margin:[7,3,0,0]}]},
        {text:page+' / '+total,fontSize:8,color:'white',alignment:'center',margin:[0,10,0,0]},
        {stack:[{text:'Ictus GPS · Pase de Planta',fontSize:8,color:'#c7d7e8'},
          {text:'Versión '+(brand.version || '0.3.1'),fontSize:8,color:'#c7d7e8',margin:[0,5,0,0]}],alignment:'right',margin:[0,3,0,0]}
      ]]},layout:{hLineWidth:()=>0,vLineWidth:()=>0,paddingLeft:()=>0,paddingRight:()=>0,paddingTop:()=>0,paddingBottom:()=>0},absolutePosition:{x:22,y:17}},
    ] }),
    // The callback triggers a full re-layout for each inserted break.
    // Let long collections flow across pages in a single pass.
    pageBreakBefore: collective ? undefined : sectionPageBreak,
    content,
  };
}
