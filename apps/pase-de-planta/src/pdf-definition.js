import { activityChart, makeSummaryReport, makeBriefReport, makeActivityReport, makeStatisticsReport, reportDateTime } from './report-model.js';
import { displayDate } from './model.js';
import { chartPercent, pieChartSvg } from './pie-charts.js';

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
const empty = text => ({ text: text || 'Sin registros.', color: '#60758a', margin: [0, 3, 0, 6] });
const table = (headers, rows, widths) => rows.length ? ({
  table: { headerRows: 1, keepWithHeaderRows: 1, dontBreakRows: true, widths: widths || headers.map(() => '*'), body: [
    headers.map(text => ({ text, bold: true, color: 'white', fillColor: blue })),
    ...rows.map((row, i) => row.map(value => ({ text: String(value ?? '—'), fillColor: i % 2 ? 'white' : pale }))),
  ] }, layout: { hLineWidth: () => .35, vLineWidth: () => 0, hLineColor: () => line,
    paddingLeft: () => 7, paddingRight: () => 7, paddingTop: () => 7, paddingBottom: () => 7 },
  margin: [0, 2, 0, 8], fontSize: 8.5,
}) : empty();
const metrics = rows => table(['Indicador', 'Resultado'], rows, ['*', 132]);

function bars(rows) {
  if (!rows.length) return empty();
  const max = Math.max(1, ...rows.map(row => row.count));
  return rows.map(row => ({ margin: [0, 2, 0, 4], columns: [
    { text: row.label || row.key || row.day, width: 177, fontSize: 8.5 },
    { width: 255, canvas: [{ type: 'rect', x: 0, y: 1, w: 240, h: 9, color: pale },
      { type: 'rect', x: 0, y: 1, w: Math.max(0, 240 * row.count / max), h: 9, color: '#2970b3' }] },
    { text: String(row.count), width: '*', fontSize: 8.5, alignment: 'right' },
  ] }));
}
function comparisonSection({ period, notice, sample, sections }) {
  const dates = (a,b) => displayDate(a) + ' – ' + displayDate(b);
  const title = 'Comparación de periodos · ' + period.days + (period.days === 1 ? ' día' : ' días');
  const body = sections.flatMap(group => [
    [{ text:group.title, colSpan:4, bold:true, color:blue, fillColor:pale },{},{},{}],
    ...group.rows.map(r => [r.label, r.currentText, r.priorText,
      r.change + (r.percent ? ' (' + r.percent + ')' : '')].map((text,index) =>
      ({ text, alignment:index ? 'right' : 'left' }))),
  ]);
  return section(title,
    { text:'Selección · ' + dates(period.start,period.end) + '      Anterior · ' + dates(period.from,period.to), margin:[0,0,0,6] },
    ...(notice ? [{ text:notice, color:ink, margin:[0,0,0,6] }] : []),
    { table:{ headerRows:1, dontBreakRows:true, widths:['*',72,72,102], body:[
      ['Indicador','Selección','Anterior','Cambio'].map((text,i) => ({
        text, bold:true, fillColor:blue, color:'white', alignment:i ? 'right' : 'left',
      })), ...body,
    ] }, fontSize:8.5, layout:{ hLineWidth:()=>.35, vLineWidth:()=>0, hLineColor:()=>line,
      paddingLeft:()=>6, paddingRight:()=>6, paddingTop:()=>5, paddingBottom:()=>5 } },
    { text:sample, margin:[0,5,0,0], fontSize:8.5, color:'#48647e' });
}

function activityChartSection(history) {
  const {title, unit, series, rows} = activityChart(history);
  const width = 266;
  const header = [unit, 'Actividad', ...series.map(s => s.label)].map((text,i) => ({
    text, color:'white', fillColor: i < 2 ? blue : series[i-2].color,
    bold:true, alignment: i < 2 ? 'left' : 'center',
  }));
  const body = rows.map(({label,values}) => [
    { text:label, margin:[0,1,0,0] },
    { canvas:values.flatMap(({fraction},i) => {
      const track = { type:'rect', x:0, y:1 + 8*i, w:width, h:6, color:pale };
      return fraction ? [track,{ ...track, w:width*fraction, color:series[i].color }] : [track];
    }) },
    ...values.map(({count}) => ({ text:String(count), bold:true, alignment:'center', margin:[0,1,0,0] })),
  ]);
  return section(title, {
    table:{ headerRows:1, keepWithHeaderRows:1, dontBreakRows:true, widths:['*',width,58,50], body:[header,...body] },
    layout:{ hLineWidth:()=>.35, vLineWidth:()=>0, hLineColor:()=>line,
      paddingLeft:()=>6, paddingRight:()=>6, paddingTop:()=>5, paddingBottom:()=>5 },
    fontSize:8.5,
  });
}
const patients = rows => table(['Cama', 'Diagnóstico', 'Situación'], rows.map(c => [
  c.bed, c.diagnosis, [c.cargo, c.transfer, c.destination, c.delays].filter(Boolean).join('\n'),
]), [57, '*', 155]);

function distributionCharts(charts) {
  return { unbreakable: true, margin: [0, 13, 0, 3], columnGap: 18, columns: charts.map(chart => ({
    width: '*', stack: [
      { text: chart.title, bold: true, color: blue, fontSize: 10, margin: [0, 0, 0, 5] },
      { text: chart.total + ' pacientes ingresados', color: '#60758a', fontSize: 8 },
      { svg: pieChartSvg(chart), width: 140, alignment: 'center', margin: [0, 3, 0, 5] },
      { table: { widths: [10, '*', 62], body: chart.slices.map(slice => [
        { canvas: [{ type: 'rect', x: 0, y: 3, w: 7, h: 7, color: slice.color }] },
        { text: slice.label, fontSize: 8, color: ink },
        { text: slice.count + ' · ' + chartPercent(slice.count, chart.total), fontSize: 8, bold: true, alignment: 'right' },
      ]) }, layout: { hLineWidth: () => 0, vLineWidth: () => 0,
        paddingLeft: () => 0, paddingRight: () => 2, paddingTop: () => 4, paddingBottom: () => 4 } },
    ],
  })) };
}

function dailyContent(r) {
  const cards = [
    ['Ingresados', r.active, blue], ['Ingresos de hoy', r.admissions, '#2467a4'],
    ['Traslados pendientes', r.transfers.length, '#905512'], ['Altas previstas', r.forecast, '#08735d'],
  ];
  const note = text => ({ text, color: '#49637a', fontSize: 8.5, margin: [0, 0, 0, 4] });
  const breakdown = (label, rows) => table(
    [label, 'Ingresados', 'Ingresos de hoy', 'Altas previstas'], rows, ['*', 78, 90, 84]);
  const transferTable = r.transfers.length ? table(
    ['Cama', 'Destino solicitado', 'Estado', 'Solicitud', 'Demora'],
    r.transfers.map(t => [t.bed, t.destination, t.status, t.requested ? displayDate(t.requested) : 'Sin fecha',
      t.days === null ? '—' : t.days + (t.days === 1 ? ' día' : ' días')]),
    [52, '*', 100, 58, 46]) : empty('No hay solicitudes pendientes.');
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
    { text: 'Traslados pendientes', style: 'section', headlineLevel: 1, margin: [0, 14, 0, 6] },
    ...(r.transfers.length ? [note('Demora en días naturales desde la solicitud vigente, de mayor a menor.')] : []),
    transferTable,
  ];
}

export function reportDefinition(selection, census, cases = [], demo = false, icon = null, brand = {}) {
  const report = selection.kind === 'summary' ? makeSummaryReport(cases)
    : selection.kind === 'brief' ? makeBriefReport(cases)
    : selection.kind === 'activity' ? makeActivityReport(census)
      : selection.kind === 'statistics' ? makeStatisticsReport(census, selection.statistics, undefined, selection.indicators)
        : selection.kind === 'daily' ? selection : null;
  if (!report) throw new Error('Tipo de documento no válido.');
  const isStatistics = report.kind === 'statistics' || report.kind === 'daily';
  const content = [
    { text: report.title, style: 'title' },
    ...(!isStatistics ? [
      { text: report.subtitle, color: '#556e84', margin: [0, 0, 0, 9] },
      { text: 'Generado: ' + reportDateTime(report.generatedAt), fontSize: 8, color: '#516a80', margin: [0, 0, 0, 12] },
    ] : []),
    ...(demo ? [{text:'DEMOSTRACIÓN LOCAL · CASOS FICTICIOS',fontSize:8,color:'#516a80',margin:[0,0,0,12]}] : []),
  ];
  if (report.kind === 'daily') {
    content.push(...dailyContent(report));
  } else if (report.kind === 'brief') {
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
  } else {
    const h = report.history;
    const indicatorSection = (group,widths) => section(group.title,table(group.headers,group.rows,widths),
      {text:group.note,fontSize:8,color:'#60758a',margin:[0,2,0,4]});
    content.push(section('Censo actual del servicio', metrics(report.census),
      { text: 'El censo actual no depende del periodo seleccionado. Camas disponibles en el mapa: ' + report.bedCount, fontSize: 8.5 }),
      indicatorSection(report.indicators.serviceOccupancy, ['*',100]),
      indicatorSection(report.indicators.occupancy, ['*',100,50,70]),
      distributionCharts(report.distributions),
      indicatorSection(report.indicators.prolonged, ['*',90,110]),
      section('Distribución actual por área', bars(report.activeZones)),
      section('Planificación de salidas', metrics(report.planning)),
      section('Previsión de alta', patients(report.forecast)),
      section('Posible salida de la Unidad de Ictus', patients(report.exitUnit)),
      section('Situación actual de traslados', bars(report.currentTransfer)),
      indicatorSection(report.indicators.delays, ['*',70,85,110]),
      section('Traslados pendientes', patients(report.currentPending)),
      section('Solicitudes denegadas', patients(report.currentDenied)),
      { text: 'Actividad del periodo seleccionado', style: 'title', pageBreak: 'before' },
      metrics(h.metrics),
      { text: 'Altas consultadas: ' + h.archiveCount + ' · Altas con estancia calculable: ' + h.staySample +
        (h.legacy ? ' · Ingresos históricos sin cargo de origen: ' + h.legacy : ''), fontSize: 8.5 },
      selection.comparison ? comparisonSection(selection.comparison) : section('Ingresos por cargo', metrics(h.cargo)),
      section('Área de ingreso', bars(h.admissionZones)),
      section('Hitos de traslado registrados en el periodo', bars(h.transferHistory)),
      activityChartSection(h));
  }
  return {
    info: { title: report.title + ' · Pase de Planta', author: 'Rafael Bustamante Toledo', subject: demo ? 'Casos ficticios de demostración' : 'Registro de Neurología' },
    pageSize: 'A4', pageMargins: [43, 98, 43, 67], compress: true,
    defaultStyle: { font: 'Roboto', fontSize: 9.5, lineHeight: 1.22, color: ink },
    styles: { title: { fontSize: 22, bold: true, color: blue, margin: [0, 0, 0, 8] },
      section: { fontSize: 12, bold: true, color: blue } },
    header: () => ({ stack: [
      { canvas: [{ type: 'rect', x: 0, y: 0, w: 595.28, h: 72, color: blue }] },
      { columns: [icon ? { width: 52, stack: [{ image: icon, width: 38, height: 38 }] } :
          { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="38" height="38"><path d="M4 31V8M34 31V16H15V25H4M34 25H4M8 16H13V24H8Z" fill="none" stroke="white" stroke-width="2"/></svg>', width: 38, margin: [0, 0, 14, 0] },
        { stack: [{ text: 'Pase de Planta', color: 'white', bold: true, fontSize: 15 },
          { text: 'Hospital Regional Universitario de Málaga · Neurología', color: '#e2edfb', fontSize: isStatistics ? 7.5 : 9, margin: [0, 4, 0, 0] }], width: isStatistics ? 246 : '*' },
        ...(isStatistics ? [{stack:[
          {text:(report.kind === 'daily' ? 'Informe diario · ' : 'Período: ') + report.subtitle,fontSize:8,color:'white'},
          {text:'Generado: ' + reportDateTime(report.generatedAt),fontSize:8,color:'#e2edfb',margin:[0,6,0,0]}
        ],width:211,alignment:'right',margin:[0,2,0,0]}] : []),
      ], absolutePosition: { x: 43, y: 17 } },
    ] }),
    footer: (page, total) => ({ stack: [
      {canvas:[{type:'rect',x:0,y:0,w:595.28,h:67,color:'#122f53'}]},
      {table:{widths:[245,61.28,245],body:[[
        {columns:[...(brand.authorImage ? [{image:brand.authorImage,width:28,height:28}] : []),
          {stack:[{text:'Rafael Bustamante Toledo',bold:true,fontSize:8.2,color:'white'},
            {text:'Neurólogo vascular · Desarrollador de apps médicas',fontSize:6.8,color:'#bed0e5',margin:[0,4,0,0]}],margin:[7,3,0,0]}]},
        {text:page+' / '+total,fontSize:8,color:'white',alignment:'center',margin:[0,10,0,0]},
        {stack:[{text:'Ictus GPS · Pase de Planta',fontSize:8,color:'#c7d7e8'},
          {text:'Versión '+(brand.version || '0.3.1'),fontSize:8,color:'#c7d7e8',margin:[0,5,0,0]}],alignment:'right',margin:[0,3,0,0]}
      ]]},layout:{hLineWidth:()=>0,vLineWidth:()=>0,paddingLeft:()=>0,paddingRight:()=>0,paddingTop:()=>0,paddingBottom:()=>0},absolutePosition:{x:22,y:17}},
    ] }),
    pageBreakBefore: sectionPageBreak,
    content,
  };
}
