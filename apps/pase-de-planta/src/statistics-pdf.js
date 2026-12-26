import { reportDay, reportDateTime } from './report-model.js';
import { displayDate } from './model.js';
import { transferMetrics } from './statistics.js';
import { indicatorPercent as pct } from './operational-statistics.js';

export const statisticsFonts = {
  Inter: { normal: 'Inter_400Regular.ttf', bold: 'Inter_700Bold.ttf' },
  Manrope: { normal: 'Manrope_700Bold.ttf', bold: 'Manrope_700Bold.ttf' },
};

// Fixed A4 coordinates in points. Each page has its own date context.
const W = 595.28, left = 35, right = W - left, width = right - left;
const navy = '#103769', ink = '#122F4B', sub = '#48617A', sea = '#008376', blue = '#1964AE';
const amber = '#AC570E', gold = '#E29632', line = '#D5E1EB', soft = '#F1F6FB', gray = '#E3ECF4';
const dash = '—';
const count = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
const days = n => count(n, 'día');
const mean = n => n == null ? dash : n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + (n === 1 ? ' día' : ' días');
const decimal = n => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });
const dated = (day, options) => new Date(day + 'T12:00:00Z').toLocaleDateString('es-ES', { ...options, timeZone:'UTC' });
const longDate = day => dated(day, { day:'numeric', month:'long', year:'numeric' });
const interval = (from, to) => {
  if (!from) return 'Todo el registro hasta el ' + longDate(to);
  if (from === to) return longDate(to);
  if (from.slice(0,7) === to.slice(0,7)) return Number(from.slice(8)) + ' al ' + longDate(to);
  return displayDate(from) + ' – ' + displayDate(to);
};
const range = (from, to) => {
  if (from.slice(0,7) === to.slice(0,7)) {
    const month=dated(to,{month:'short'}).replace('.', '');
    return (from===to?'':from.slice(8)+'–')+to.slice(8)+' '+month;
  }
  const part = day => day.slice(8) + '/' + day.slice(5,7);
  return from === to ? part(to) : part(from) + '–' + part(to);
};

// Aggregate adjacent calendar buckets instead of dropping observations or adding pages.
export function chartBuckets(history) {
  const { timeline, monthly } = history;
  const maxDigits = String(Math.max(history.admitted, history.discharged)).length;
  const limit = maxDigits <= 3 ? 10 : maxDigits <= 5 ? 7 : 5;
  const step = timeline.length <= limit ? 1 :
    (monthly ? Math.ceil(timeline.length / limit) : 7 * Math.ceil(timeline.length / (limit * 7)));
  const result = [];
  for (let i=0; i<timeline.length; i+=step) {
    const group = timeline.slice(i, i + step);
    const first = group[0].day, last = group.at(-1).day;
    let label;
    if (monthly) {
      const month = m => m.slice(5) + '/' + m.slice(2,4);
      label = first === last ? month(first) : month(first) + '–' + month(last);
    } else if (first === last) {
      const name = dated(first, {weekday:'short'}).replace('.', '');
      label = name[0].toUpperCase() + name.slice(1) + ' ' + first.slice(8);
    } else label = range(first, last);
    result.push({ label, total:group.reduce((n,r)=>n+r.total,0), discharged:group.reduce((n,r)=>n+r.discharged,0) });
  }
  return { rows:result, unit:step === 1 ? (monthly ? 'mes' : 'día') : 'intervalo' };
}

function ring(slices, total, colors) {
  let angle = -Math.PI / 2;
  const point = a => [42 + 40*Math.cos(a), 42 + 40*Math.sin(a)].join(' ');
  const sectors = slices.map(({count:n}, i) => {
    if (!n) return '';
    if (n === total) return '<circle cx="42" cy="42" r="40" fill="'+colors[i]+'"/>';
    const start = point(angle);
    angle += n / total * Math.PI * 2;
    return '<path d="M42 42 L'+start+' A40 40 0 '+(n*2>total?1:0)+' 1 '+point(angle)+' Z" fill="'+colors[i]+'" stroke="white" stroke-width="1.2"/>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84">'+
    (sectors || '<circle cx="42" cy="42" r="40" fill="'+gray+'"/>') +
    '<circle cx="42" cy="42" r="28" fill="white"/></svg>';
}

// Keep text selectable and the figures vector-based at any print resolution.
function drawing(brand) {
  const stack = [];
  const branded = !!brand.hospitalImage;
  function text(x, y, value, size=10, style='r', color=ink, align='left', max=right-left) {
    const str = String(value);
    const font = branded ? (style === 'h' ? 'Manrope' : 'Inter') : 'Roboto';
    // Reserve room for long figures, negative percentages and custom date ranges.
    const units = [...str].reduce((n,ch)=>n+(' iltjf:.,/·'.includes(ch) ? .30 : 'MW%mw'.includes(ch) ? .9 :
      /[0-9A-Z]/.test(ch) ? .66 : .56),0);
    const fontSize = Math.min(size, max / Math.max(1,units));
    const offset = align === 'center' ? max/2 : align === 'right' ? max : 0;
    const start = Math.max(0, x-offset);
    const span = align === 'right' ? x-start : align === 'center' ? 2*(x-start) : Math.min(max,W-x);
    const ascent = font === 'Manrope' ? 1.066 : font === 'Inter' ? .96875 : .928;
    stack.push({absolutePosition:{x:start,y:y-fontSize*ascent},
      columns:[{width:span, text:str, noWrap:true, alignment:align, font, fontSize, bold:style!=='r', color}]});
  }
  const end = (x,y,value,size=9,style='r',color=sub,max=width) => text(x,y,value,size,style,color,'right',max);
  const mid = (x,y,value,size,style,color,max) => text(x,y,value,size,style,color,'center',max);
  const shape = vector => stack.push({absolutePosition:{x:0,y:0},canvas:[vector]});
  const rect = (x,y,w,h,color,r=0) => shape({type:'rect',x,y,w,h,color,r});
  const rule = (x1,y1,x2,y2=y1,lineColor=line) => shape({type:'line',x1,y1,x2,y2,lineColor,lineWidth:.7});
  const image = (name,x,y,w,h) => stack.push({image:name,absolutePosition:{x,y},width:w,height:h});
  const svg = (data,x,y,w) => stack.push({svg:data,absolutePosition:{x,y},width:w});
  return {stack,text,end,mid,rect,rule,image,svg};
}

function reportHeader({rect,image,text,mid},demo,icon,brand,title,caption) {
  rect(0,0,W,65,navy);
  if (icon) image('app',left,14,37,37);
  text(left+48,30,'Pase de Planta',17,'h','white');
  text(left+48,45,'Servicio de Neurología',9.4,'r','#CDE4FC');
  if (brand.hospitalImage) image('hospital',right-143,14.8,143,143*512/2068);
  text(left,104,title,25,'h');
  if (demo) {
    rect(right-99,83,99,21,'#FFF1DC',5);
    mid(right-49.5,97,'DATOS FICTICIOS',8.4,'b','#8A4710',94);
  }
  text(left,124,caption,10,'r',sub);
}

// The full report uses page coordinates. Daily pages use a local footer origin.
function reportFooter({rule,image,svg,text,end},brand,number,total,y) {
  rule(left,y,right);
  if (brand.authorImage) {
    image('author',left,y+10,24,24);
    svg('<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="-1 -1 26 26"><path fill="white" fill-rule="evenodd" d="M-1 -1 H25 V25 H-1Z M12 0 A12 12 0 1 0 12 24 A12 12 0 1 0 12 0Z"/></svg>',left-1,y+9,26);
  }
  text(left+32,y+20,'Rafael Bustamante Toledo',8.5,'b');
  text(left+32,y+32,'Neurólogo vascular · Desarrollador de apps médicas',7.8,'r',sub);
  end(right-56,y+25,'Ictus GPS  ·  Pase de Planta',8.6,'b',navy);
  rule(right-46,y+14,right-46,y+30);
  end(right,y+25,String(number).padStart(2,'0')+' / '+String(total).padStart(2,'0'),9,'b',sea);
}

function sheet(number,demo,icon,brand,title,caption) {
  const page = drawing(brand);
  reportHeader(page,demo,icon,brand,title,caption);
  reportFooter(page,brand,number,3,789);
  const {stack,text,end,mid,rect,rule,svg} = page;
  function section(y,name,note='') {
    rect(left,y-11,3,13,sea,1.3);
    text(left+11,y,name,14,'h',navy);
    if (note) end(right,y,note,9,'r',sub,242);
  }
  function metrics(y,h,items) {
    const w=width/items.length;
    rect(left,y,width,h,soft,9);
    items.forEach(([label,value,note,col],j)=>{
      const x=left+j*w;
      if(j) rule(x,y+14,x,y+h-14,'#CBDCE9');
      text(x+13,y+20,label,9.3,'b',sub,'left',w-22);
      text(x+13,y+49,value,23,'h',col,'left',w-20);
      text(x+13,y+68,note,8.7,'r',sub,'left',w-20);
    });
  }
  function table(y,heads,rows,points,height) {
    rect(left,y,width,23,soft,4);
    const row=(values,baseline,heading)=>values.forEach((v,j)=>{
      const style=heading||j===1?'b':'r', col=heading?sub:j===1?blue:ink;
      if(j) end(points[j],baseline,v,heading?8.8:9.8,style,col,j===1?100:points[j]-points[j-1]-6);
      else text(points[0],baseline,v,heading?8.8:9.8,style,col,'left',points[1]-points[0]-103);
    });
    row(heads,y+15,true);
    rows.forEach((values,j)=>{
      const top=y+23+j*height;
      row(values,top+height/2+3.3,false);
      rule(left,top+height,right);
    });
  }
  function note(y,heading,body) {
    rect(left,y,width,52,'#E8F7F2',8);
    text(left+13,y+19,heading,10.5,'b','#00695E','left',width-26);
    text(left+13,y+36,body,9.6,'r',ink,'left',width-26);
  }
  function bar(x,y,w,h,percent,col) {
    rect(x,y,w,h,gray,h/2);
    const used=w*Math.min(1,percent/100);
    if(used>0)rect(x,y,used,h,col,Math.min(h,used)/2);
  }
  function donut(x,title,chart,colors,labels) {
    text(x,449,title,11,'b');
    svg(ring(chart.slices,chart.total,colors),x,466,84);
    mid(x+42,514,chart.total,17,'h',navy,49);
    chart.slices.forEach(({count:n,label},j)=>{
      const y=chart.slices.length===2 ? 486+39*j : 474+30*j;
      rect(x+97,y-7,7,7,colors[j],1.7);
      text(x+110,y,labels?.[j] || label,9.2,'r',sub,'left',138);
      text(x+110,y+14,n+'  ·  '+pct(chart.total ? 100*n/chart.total : null),10.7,'b',ink,'left',135);
    });
  }
  return {node:{stack,...(number>1?{pageBreak:'before'}:{})},text,end,mid,rect,rule,section,metrics,table,note,bar,donut};
}

function activity(page,history) {
  const {rows,unit}=chartBuckets(history);
  page.section(253,'Ingresos y altas por '+unit);
  for(const [x,color,label] of [[414,blue,'Ingresos'],[500,sea,'Altas']]){
    page.rect(x,246,8,8,color,2);
    page.text(x+13,253,label,9,'r',sub);
  }
  const max=Math.max(0,...rows.map(r=>Math.max(r.total,r.discharged)));
  if (!max) {
    page.rect(left,278,width,130,soft,8);
    page.mid(W/2,346,'Sin ingresos ni altas en el periodo seleccionado.',11,'b',sub,width);
    return;
  }
  const ticks=Math.min(5,max), step=Math.ceil(max/ticks), dy=107/(step*ticks);
  const x0=left+Math.max(21,String(step*ticks).length*6+7);
  const pitch=(right-x0-2)/rows.length, barW=Math.min(16,pitch*.32);
  for(let k=0;k<=ticks;k++) {
    const y=403-k*step*dy;
    page.rule(x0,y,right,y,k?'#E4ECF2':line);
    page.end(x0-10,y+3,k*step,8.4);
  }
  rows.forEach((row,j)=>{
    const x=x0+(j+.5)*pitch;
    for(const [value,sign,col] of [[row.total,-1,blue],[row.discharged,1,sea]]) {
      const cx=x+sign*Math.min(pitch*.23,Math.max(10,3.3*String(max).length));
      const height=value*dy;
      if(value) {
        page.rect(cx-barW/2,403-height,barW,height,col,Math.min(2,height/2));
        page.rect(cx-barW/2,403-Math.min(3,height),barW,Math.min(3,height),col);
      }
      page.mid(cx,398-height,value,9.6,'b',col,Math.min(.45*pitch,2*Math.abs(cx-x)-1));
    }
    page.mid(x,421,row.label,9,'r',sub,pitch-4);
  });
}

function comparisonTable(page,y,heading,rows,comparison,index,height) {
  if(!comparison || comparison.notice) {
    page.table(y,[heading,'Periodo seleccionado'],rows,[left+10,right-10],height);
    return;
  }
  const p=comparison.period;
  const columns=[heading,range(p.start,p.end),range(p.from,p.to),'Cambio','Variación'];
  const body=comparison.sections[index].rows.map(r=>[r.label,r.currentText,r.priorText,r.change,r.percent || (r.before>0 && r.value===r.before ? '0 %' : dash)]);
  page.table(y,columns,body,[left+10,298,388,462,right-10],height);
}

function comparisonNote(row, fallback, stay=false) {
  if (row?.before == null || row.value == null) return fallback;
  const change = stay ? row.change.replace(/ d$/, Math.abs(row.value-row.before)===1?' día':' días') :
    row.percent || (row.change === '0' ? 'Sin cambio' : row.change);
  return change+' frente a '+decimal(row.before);
}
function waitingNote(ind) {
  const row=ind.delays[0];
  if (!row.eligible) return 'No hay traslados pendientes.';
  if (!row.sample) return 'Sin fechas de solicitud válidas para calcular la espera.';
  const threshold=days(ind.settings.delayThreshold);
  if(row.missing) return 'Con fecha válida, '+row.sample+' de '+row.eligible+'. Con más de '+threshold+' de espera, '+row.above+'.';
  if(row.sample===1) return 'La única solicitud pendiente '+(row.above?'supera ':'no supera ')+threshold+' de espera.';
  return 'De los '+row.sample+' pacientes pendientes de traslado, '+row.above+(row.above===1?' lleva':' llevan')+' más de '+threshold+' en espera.';
}

function summaryPage(page,r,comparison,dateStamp) {
  const {history:h,indicators:ind}=r;
  const previous = comparison && !comparison.notice ? comparison.sections[0].rows : [];
  const balance=h.admitted-h.discharged;
  page.metrics(143,81,[
    ['Ingresos',h.admitted,comparisonNote(previous[0],'En el periodo'),blue],
    ['Altas efectivas',h.discharged,comparisonNote(previous[1],'En el periodo'),sea],
    ['Balance',(balance>0?'+':'')+balance,'Ingresos menos altas',navy],
    ['Estancia al alta',mean(h.meanStay),comparisonNote(previous[2],h.staySample?'Media del periodo':'Sin fechas válidas',true),navy],
  ]);
  activity(page,h);
  let stayNote = h.discharged ? 'Altas con estancia calculable · '+h.staySample+' de '+h.discharged+' en el periodo seleccionado.' :
    'Sin altas en el periodo. No se calcula la estancia media al alta.';
  if(previous.length) stayNote=comparison.sample;
  page.text(left,446,stayNote,9.3,'r',sub);
  if (comparison?.notice) page.text(left,460,comparison.notice,8.8,'r',amber);
  page.section(480,'Ingresos por cargo');
  comparisonTable(page,492,'Cargo al ingreso',[['Ictus',h.admittedIctus],['Neurología General',h.admittedGeneral]],comparison,1,25);
  const byArea=Object.fromEntries(h.admissionZones.map(v=>[v.key,v.count]));
  page.text(left,586,'Ubicación al ingreso',9.4,'b');
  page.text(left+112,586,byArea.ui+' en la Unidad de Ictus, '+byArea.ward+' en planta y '+
    (h.admitted-byArea.ui-byArea.ward)+' fuera de las áreas propias.',9.4,'r',sub,'left',width-112);
  const unknown=h.admitted-h.admittedIctus-h.admittedGeneral;
  if (h.legacy || unknown) page.text(left,601,[
    h.legacy?'Origen incompleto en '+h.legacy+' ingresos. Se usa el último dato disponible.':'',
    unknown?'Sin cargo registrado en '+unknown+'.':'',
  ].filter(Boolean).join(' '),8.4,'r',amber);
  page.rule(left,611,right);
  page.section(643,'Situación actual',dateStamp);
  const outside=r.distributions[1].slices[1].count;
  page.metrics(658,79,[
    ['Ingresados',ind.active,ind.serviceOccupancy.assigned+' camas asignadas',navy],
    ['Ectópicos',outside,ind.active?pct(100*outside/ind.active)+' del censo':'Sin ingresos activos',amber],
    ['Altas previstas',r.forecast,'Altas hospitalarias',sea],
    ['Traslados',ind.pending,'Solicitudes pendientes',blue],
  ]);
  page.text(left,759,waitingNote(ind),10.2,'b');
}

function censusPage(page,r) {
  const ind=r.indicators, service=ind.serviceOccupancy, own=ind.occupancy[2];
  const outside=ind.active-own.occupied;
  page.metrics(143,83,[
    ['Ingresados',ind.active,'En todo el servicio',navy],
    ['Censo / dotación',pct(service.percent),count(ind.active,'paciente')+' / '+service.assigned+' camas',blue],
    ['Ocupación física',pct(own.percent),own.occupied+' de '+own.capacity+' camas propias',sea],
    ['Estancia actual',mean(r.activeStay),ind.validStays?'Media de '+count(ind.validStays,'paciente'):'Sin fechas válidas',navy],
  ]);
  page.section(256,'Ocupación de las áreas propias');
  ind.occupancy.forEach((o,j)=>{
    const y=286+29*j;
    page.text(left,y,j===2?'Total':o.label,10,j===2?'b':'r');
    page.bar(171,y-8,178,9,o.percent,j===2?sea:blue);
    page.end(400,y,o.occupied+' / '+o.capacity,10,'b',ink,48);
    page.end(482,y,count(o.free,'libre'),9.3);
    page.end(right,y,pct(o.percent),10,'b',navy,72);
  });
  const title=service.excess ? 'El censo supera la dotación asignada en '+count(service.excess,'paciente')+'.' :
    own.free && outside ? '¿Por qué '+(own.free===1?'queda 1 cama libre':'quedan '+own.free+' camas libres')+' si hay '+count(ind.active,'paciente ingresado','pacientes ingresados')+'?' :
    'Censo del servicio y ocupación física';
  page.note(362,title, ind.active ?
    count(own.occupied,'paciente ocupa','pacientes ocupan')+' camas propias de Neurología y '+outside+' '+(outside===1?'está':'están')+' fuera de esas áreas.' :
    'No hay pacientes ingresados en el momento de generar el informe.');
  page.donut(left,'Por cargo',r.distributions[0],[blue,sea,sub]);
  page.rule(294,441,294,549);
  page.donut(313,'Por ubicación',r.distributions[1],[navy,gold],['Áreas propias','Ectópicos y Urgencias']);
  const zones=Object.fromEntries(r.activeZones.map(z=>[z.key,z.count]));
  page.text(left,575,'Ectópicos',9.5,'b');
  page.text(left+64,575,['Pabellón A  '+zones.a,'Pabellón B  '+zones.b,'UCRI  '+zones.ucri,
    'UCA  '+zones.uca,'URPA  '+zones.urpa,'Urgencias  '+zones.er].join('     ·     '),9.2,'r',sub,'left',width-64);
  page.rule(left,595,right);
  page.section(624,'Estancias prolongadas',ind.validStays+' de '+ind.active+' ingresos con fecha válida');
  ind.prolonged.forEach((o,j)=>{
    const y=653+j*26;
    page.text(left,y,'Más de '+days(o.threshold),9.9);
    page.bar(166,y-7,218,8,o.percent,blue);
    page.end(479,y,ind.active && !ind.validStays?dash:count(o.count,'paciente'),9.6,'r',ink,89);
    page.end(right,y,pct(o.percent),10,'b',navy);
  });
  page.text(left,726,'Los grupos se solapan. Las estancias de más de '+days(ind.prolonged[2].threshold)+' también cuentan en los otros dos grupos.',9.1,'r',sub);
  page.rect(left,744,width,30,soft,5);
  page.text(left+12,763,'Previsión de salidas',9.5,'b',navy);
  page.text(left+131,763,count(r.forecast,'alta hospitalaria','altas hospitalarias')+' y '+
    count(r.exitUnit,'posible salida','posibles salidas')+' de la Unidad de Ictus.',9.5,'r',ink,'left',width-143);
}

function transfersPage(page,r,comparison) {
  const {indicators:ind,history:h,currentTransfer:states,longestWait}=r;
  page.section(161,'Estado de las solicitudes',count(ind.pending,'pendiente')+'  ·  '+count(states[3].count,'denegada'));
  const w=(width-18)/3;
  [['Valoración',blue,'Sin decisión'],['Gestión',sea,'Aceptada, sin gestionar'],['Traslado',navy,'Gestionada, sin traslado']].forEach(([name,color,description],j)=>{
    const x=left+j*(w+9), n=states[j].count;
    page.rect(x,179,w,69,soft,7);
    page.text(x+12,207,n,21,'h',color,'left',52);
    page.text(x+37+Math.min(34,(String(n).length-1)*12),205,name,11.3,'b');
    page.text(x+12,232,description,9.4,'r',sub);
  });
  page.text(left,269,'Las solicitudes denegadas se registran aparte y quedan fuera del cálculo de las demoras.',9.5,'r',sub);
  page.section(304,'Tiempo de espera de los traslados pendientes');
  page.table(320,['Desde la fecha de','Mediana','Más de '+days(ind.settings.delayThreshold),'Con fecha válida'],
    ind.delays.map(o=>[o.label,o.median==null?dash:decimal(o.median)+(o.median===1?' día':' días'),o.above??dash,o.sample+' de '+o.eligible]),
    [left+10,291,419,right-10],28);
  page.text(left,449,'Cada fila cuenta los días naturales desde el hito indicado hasta la fecha del informe. Un mismo paciente',9.25,'r',sub);
  page.text(left,462,'puede aparecer en varias filas. Se incluyen solo las solicitudes pendientes que han alcanzado cada hito.',9.25,'r',sub);
  let detail='Las solicitudes denegadas y las ya resueltas no se contabilizan como pendientes.';
  if (longestWait) {
    detail=(ind.delays[0].missing?'Entre las solicitudes con fecha, la':'La solicitud')+' más antigua '+(longestWait.days?'lleva '+days(longestWait.days)+' pendiente.':'se registró hoy.');
    if(longestWait.managed!=null) detail+=longestWait.managed?' El traslado se gestionó hace '+days(longestWait.managed)+'.':' El traslado se gestionó hoy.';
  } else if(ind.pending) detail='Falta la fecha de solicitud. No se asigna una demora de cero a los casos sin fecha.';
  const wait=ind.delays[0];
  const headline=wait.sample && !wait.missing && wait.eligible>1 ?
    wait.above+' de las '+wait.eligible+' solicitudes '+(wait.above===1?'supera':'superan')+' los '+days(ind.settings.delayThreshold)+' de espera.' :
    waitingNote(ind);
  page.note(479,headline,detail);
  const prior=comparison?.period;
  const periodLabel=prior ? displayDate(h.start)+' – '+displayDate(h.end)+'  ·  '+displayDate(prior.from)+' – '+displayDate(prior.to) : interval(h.start,h.end);
  page.section(570,'Actividad de traslados',periodLabel);
  comparisonTable(page,587,'Hito registrado',h.transferHistory.map((v,j)=>[transferMetrics[j][1],v.count]),comparison,2,23);
  page.text(left,746,'Una solicitud puede generar varios hitos, incluso en semanas distintas. El recuento refleja la fecha de cada hito.',9.1,'r',sub);
  if (comparison) page.text(left,763,comparison.notice || 'Cuando el valor anterior es cero, la variación porcentual se muestra con un guion.',9.1,'r',sub);
}

function reportImages(icon,brand) {
  return {...(icon?{app:icon}:{}),...(brand.authorImage?{author:brand.authorImage}:{}),...(brand.hospitalImage?{hospital:brand.hospitalImage}:{})};
}

export function dailyLayout(report,demo,icon,brand) {
  const time = reportDateTime(report.generatedAt).slice(-5);
  const day = longDate(reportDay(report.generatedAt));
  const caption = 'Situación a las '+time+' h del '+day+'   ·   Todas las ubicaciones';
  const bottom = 62;
  return {
    info:{title:report.title+' · Pase de Planta',author:'Rafael Bustamante Toledo',subject:demo?'Datos ficticios':'Servicio de Neurología'},
    pageSize:'A4',pageMargins:[left,135,left,bottom],compress:true,
    defaultStyle:{font:brand.hospitalImage?'Inter':'Roboto',fontSize:9.5,color:ink},
    images:reportImages(icon,brand),
    header:()=>{
      const page = drawing(brand);
      reportHeader(page,demo,icon,brand,report.title,caption);
      return {stack:page.stack};
    },
    footer:(number,total,size)=>{
      const page = drawing(brand);
      reportFooter(page,brand,number,total,789-(size.height-bottom));
      return {stack:page.stack};
    },
  };
}

export function statisticsDefinition(report,comparison,demo,icon,brand={}) {
  const {history:h,generatedAt}=report, day=longDate(reportDay(generatedAt)), time=reportDateTime(generatedAt).slice(-5)+' h';
  const date='Situación a las '+time+' del '+day+'   ·   ';
  const dates=interval(h.start,h.end)+(comparison?'   ·   Periodo anterior, del '+interval(comparison.period.from,comparison.period.to):'');
  const pages=[
    sheet(1,demo,icon,brand,'Actividad asistencial',dates),
    sheet(2,demo,icon,brand,'Censo y ocupación',date+'Todas las ubicaciones'),
    sheet(3,demo,icon,brand,'Traslados y demoras',date+'Solicitudes vigentes'),
  ];
  summaryPage(pages[0],report,comparison,day+'  ·  '+time);
  censusPage(pages[1],report);
  transfersPage(pages[2],report,comparison);
  return {
    info:{title:'Actividad asistencial · Pase de Planta',author:'Rafael Bustamante Toledo',subject:demo?'Datos ficticios':'Servicio de Neurología'},
    pageSize:'A4',pageMargins:[0,0,0,0],compress:true,
    defaultStyle:{font:brand.hospitalImage?'Inter':'Roboto',fontSize:10},
    images:reportImages(icon,brand),
    content:pages.map(p=>p.node),
  };
}
