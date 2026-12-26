import {
  activityGroups, recentActivity, displayDate, diagnosisTitle, cargoName,
  transferLabel, transferHistoryText, zone, evolutionTime, allBeds, zones, date, transferDelays,
} from './model.js';
import { calculateStatistics, transferMetrics, elapsedDays } from './statistics.js';
import { censusDistributions } from './pie-charts.js';
import { currentIndicators, indicatorTables } from './operational-statistics.js';
import { briefCase, pendingText } from './pase-tools.js';

export const reportDay = value => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(value));

export const reportDateTime = value => {
  const at = new Date(value);
  if (!Number.isFinite(at.getTime())) return 'Fecha no registrada';
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(at);
};

export function makeSummaryReport(cases, generatedAt = new Date().toISOString()) {
  return {
    kind: 'summary', title: cases.length === 1 ? 'Resumen clínico' : 'Resumen clínico del servicio',
    generatedAt, subtitle: cases.length + (cases.length === 1 ? ' caso' : ' casos'),
    cases: cases.map(c => ({
      bed: c.bed, diagnosis: diagnosisTitle(c.diagnosis),
      meta: [c.sex || 'Sexo no indicado', c.age == null ? null : c.age + ' años',
        cargoName(c.cargo), 'Ingreso: ' + displayDate(c.admission),
        c.dischargedAt ? 'Alta: ' + reportDateTime(c.dischargedAt) : null].filter(Boolean).join(' · '),
      history: c.history || 'No consta', focus: pendingText(c),
      notices: [c.vigilance ? 'Vigilancia especial' : null,
        c.dischargeForecast ? 'Previsión de alta' : null,
        zone(c.bed) === 'ui' && c.unitExit ? 'Posible salida de Unidad de Ictus' : null].filter(Boolean),
      transfer: c.transfer && c.transfer !== 'none'
        ? transferLabel(c.transfer) + ' · ' + (c.destination || 'Destino no indicado') +
          (transferHistoryText(c) ? '\n' + transferHistoryText(c) : '') : 'Sin traslado registrado',
      evolutions: [...(c.evolutions || [])].map(n => ({
        date: displayDate(n.date), time: evolutionTime(n) || 'Hora no registrada',
        actor: n.actor || 'Profesional', text: n.text || '',
      })),
    })),
  };
}

export function makeBriefReport(cases, generatedAt = new Date().toISOString()) {
  return {kind:'brief',title:'Pase breve de Neurología',subtitle:cases.length+' casos · Cama, diagnóstico, última evolución y pendientes',
    generatedAt,cases:cases.map(briefCase)};
}

export function makeActivityReport(census, asOf = Date.now()) {
  const rows = recentActivity(census, asOf);
  const cutoff = asOf - 86400000;
  const tracking = Date.parse(census.activitySince);
  return {
    kind: 'activity', title: 'Novedades de las últimas 24 horas',
    generatedAt: new Date(asOf).toISOString(),
    subtitle: reportDateTime(cutoff) + ' — ' + reportDateTime(asOf),
    count: rows.length,
    notices: [!Number.isFinite(tracking) || tracking > cutoff
      ? 'El registro de novedades comienza con la activación de esta función. No se reconstruyen operaciones anteriores.' : null,
      Date.parse(census.activityTruncatedAt) >= cutoff
        ? 'Se ha alcanzado el límite de conservación: se muestran las operaciones más recientes.' : null].filter(Boolean),
    groups: activityGroups.map(([type, title]) => ({ title,
      rows: rows.filter(row => row.type === type).map(row => ({
        at: reportDateTime(row.at),
        bed: row.type === 'move' ? row.bed + ' → ' + row.target : row.bed,
        diagnosis: diagnosisTitle(row.diagnosis), detail: row.detail || '', actor: row.actor || 'Profesional',
      })),
    })),
  };
}

// A statistics export captures the completed historical query already displayed.
// No archived clinical text is sent; current-state data is rebuilt on the server.
export function statisticsSnapshot(x, start, end, archiveCount) {
  return {
    complete: true, start, end, archiveCount,
    admitted: x.admitted, discharged: x.discharged, totalAll: x.totalAll,
    meanStay: x.meanStay, staySample: x.staySample,
    admittedIctus: x.admittedIctus, admittedGeneral: x.admittedGeneral, legacy: x.legacy,
    monthly: x.monthly, timeline: x.timeline.map(row => ({ day: row.day, total: row.total, discharged: row.discharged })),
    admissionZones: x.admissionZones.map(row => ({ key: row.key, count: row.count })),
    transferHistory: x.transferHistory.map(row => ({ stage: row.stage, count: row.count })),
  };
}

export function validateStatisticsSnapshot(value, activeCount, today = date()) {
  const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 10000000;
  const day = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
  const n = value;
  if (!n || n.complete !== true || (n.start !== '' && !day(n.start)) || !day(n.end) ||
      n.end > today || (n.start && n.start > n.end) || typeof n.monthly !== 'boolean') return null;
  const keys = ['archiveCount', 'admitted', 'discharged', 'totalAll', 'staySample',
    'admittedIctus', 'admittedGeneral', 'legacy'];
  if (!keys.every(key => count(n[key])) || n.totalAll < activeCount ||
      n.totalAll > activeCount + n.archiveCount || n.admitted > n.totalAll ||
      n.discharged > n.archiveCount || n.staySample > n.discharged || n.legacy > n.admitted ||
      n.admittedIctus + n.admittedGeneral > n.admitted ||
      (n.staySample === 0 ? n.meanStay !== null :
        typeof n.meanStay !== 'number' || !Number.isFinite(n.meanStay) || n.meanStay < 0 || n.meanStay > 366000)) return null;
  if (!Array.isArray(n.timeline) || n.timeline.length > 1200 ||
      n.timeline.some((row, i) => !row || !count(row.total) || !count(row.discharged) ||
        (n.monthly ? !/^\d{4}-(0[1-9]|1[0-2])$/.test(row.day) : !day(row.day)) ||
        (n.start && row.day < n.start.slice(0, n.monthly ? 7 : 10)) ||
        row.day > n.end.slice(0, n.monthly ? 7 : 10) || (i > 0 && row.day <= n.timeline[i - 1].day)) ||
      n.timeline.reduce((sum, row) => sum + row.total, 0) !== n.admitted ||
      n.timeline.reduce((sum, row) => sum + row.discharged, 0) !== n.discharged) return null;
  const validRows = (rows, expected, key) => Array.isArray(rows) && rows.length === expected.length &&
    expected.every(([id], i) => rows[i]?.[key] === id && count(rows[i].count));
  if (!validRows(n.admissionZones, zones, 'key') ||
      n.admissionZones.reduce((sum, row) => sum + row.count, 0) !== n.admitted ||
      !validRows(n.transferHistory, transferMetrics, 'stage')) return null;
  return statisticsSnapshot(n, n.start, n.end, n.archiveCount);
}

// Use civil days rather than local hours so clock changes never shift the comparison.
export function comparisonPeriod(start, end, reference = '') {
  const span = elapsedDays(start, end);
  if (span === null) return null;
  const shift = (day, offset) => new Date(Date.parse(day) + offset * 86400000).toISOString().slice(0,10);
  const latest = shift(start, -span - 1);
  if (elapsedDays(latest, start) === null || latest.startsWith('0000')) return null;
  const from = reference || latest;
  if (elapsedDays(from, latest) === null || from.startsWith('0000')) return null;
  return { start, end, days: span + 1, latest, from, to: shift(from, span) };
}

const comparisonNumber = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
function signedChange(value) {
  const rounded = Math.round(Math.abs(value) * 10) / 10;
  if (!rounded) return value === 0 ? '0' : (value < 0 ? '−' : '+') + '<0,1';
  return (value > 0 ? '+' : '−') + comparisonNumber.format(rounded);
}

// Keep clinical rows in the in-memory detail map. Only aggregates go to the PDF.
export function periodComparison(selected, active, archive, period, groups) {
  const previous = new Map();
  const prior = calculateStatistics(active, archive, period.from, period.to, period.to, previous);
  const hasActivity = x => x.admitted || x.discharged || x.transferHistory.some(t => t.count);
  const notice = !hasActivity(prior) ? 'Sin actividad registrada en el periodo anterior. No se calcula la variación.' : '';
  const row = (key, label, value, before) => {
    const id = 'history-' + key;
    groups?.set('previous-' + id, previous.get(id));
    const stay = key === 'stay';
    const format = n => n === null ? '—' : comparisonNumber.format(n) + (stay ? ' d' : '');
    const valid = !notice && value !== null && before !== null;
    const change = valid ? signedChange(value - before) + (stay ? ' d' : '') : '—';
    const percent = valid && !stay && before > 0 && value !== before
      ? signedChange((value - before) * 100 / before) + ' %' : '';
    return { id, label, value, before, currentText:format(value), priorText:format(before), change, percent };
  };
  return {
    period, notice,
    sample: 'Altas con estancia calculable · ' + selected.staySample + ' de ' + selected.discharged +
      ' en la selección y ' + prior.staySample + ' de ' + prior.discharged + ' en el periodo anterior.',
    sections: [
      { title:'Actividad', rows:[
        row('admitted','Ingresos',selected.admitted,prior.admitted),
        row('discharged','Altas',selected.discharged,prior.discharged),
        row('stay','Estancia media al alta',selected.meanStay,prior.meanStay),
      ] },
      { title:'Ingresos por cargo', rows:[
        row('ictus','Ictus',selected.admittedIctus,prior.admittedIctus),
        row('general','Neurología General',selected.admittedGeneral,prior.admittedGeneral),
      ] },
      { title:'Hitos de traslado', rows:selected.transferHistory.map((t,i) =>
        row('event-' + t.stage,t.label,t.count,prior.transferHistory[i].count)) },
    ],
  };
}

// Share the labels, colours and a single linear scale across the screen and A4.
export function activityChart({ timeline, monthly }) {
  const peak = timeline.reduce((max, row) => Math.max(max, row.total, row.discharged), 1);
  const series = [
    { label: 'Ingresos', field: 'total', color: '#2266a9', prefix: 'history-day-' },
    { label: 'Altas', field: 'discharged', color: '#10816f', prefix: 'history-discharge-day-' },
  ];
  return {
    title: monthly ? 'Ingresos y altas por mes' : 'Ingresos y altas por día',
    unit: monthly ? 'Mes' : 'Día', series,
    rows: timeline.map(row => ({
      day: row.day,
      label: monthly ? row.day.slice(5) + '/' + row.day.slice(0,4) : displayDate(row.day),
      values: series.map(({field}) => ({ count: row[field], fraction: row[field] / peak })),
    })),
  };
}

// Use the full archive so an admission and discharge on the same day still count.
// Only the pending transfer list needs bed-level information.
export function makeDailyReport(census, archive, generatedAt = new Date().toISOString()) {
  const today = reportDay(generatedAt);
  const x = calculateStatistics(Object.values(census.cases), archive, today, today, today);
  const transfers = x.currentPending.map(c => {
    const request = transferDelays(c, today).find(d => d.key === 'assessment');
    return {
      bed: c.bed, destination: c.destination?.trim() || 'Sin especificar',
      status: transferLabel(c.transfer), requested: request?.date ?? null, days: request?.days ?? null,
    };
  }).sort((a,b) => (b.days ?? -1) - (a.days ?? -1) || a.bed.localeCompare(b.bed, 'es', { numeric: true }));
  const areas = [
    ['Unidad de Ictus', ['ui']], ['Planta de Neurología', ['ward']],
    ['Ectópicos y Urgencias', ['ucri', 'uca', 'urpa', 'a', 'b', 'er']],
  ];
  const areaCount = (zones, keys) => zones.reduce((n, r) => n + (keys.includes(r.key) ? r.count : 0), 0);
  const forecastBy = predicate => x.forecast.filter(predicate).length;
  return {
    kind: 'daily', title: 'Informe diario', subtitle: displayDate(today), generatedAt,
    active: x.active, admissions: x.admitted, forecast: x.forecast.length, transfers, legacy: x.legacy,
    byCargo: [
      ['Ictus', x.activeIctus, x.admittedIctus, forecastBy(c => c.cargo === 'ictus')],
      ['Neurología General', x.activeGeneral, x.admittedGeneral, forecastBy(c => c.cargo === 'general')],
    ],
    byArea: areas.map(([label, keys]) => [label, areaCount(x.activeZones, keys),
      areaCount(x.admissionZones, keys), forecastBy(c => keys.includes(zone(c.bed)))]),
  };
}

export function makeStatisticsReport(census, history, generatedAt = new Date().toISOString(), settings) {
  const current = calculateStatistics(Object.values(census.cases), [], '', history.end, reportDay(generatedAt));
  const days = value => value === null ? 'No disponible' :
    value.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' días';
  const patients = cases => [...cases].sort((a, b) => a.bed.localeCompare(b.bed, 'es', { numeric: true }))
    .map(c => ({ bed: c.bed, diagnosis: diagnosisTitle(c.diagnosis), cargo: cargoName(c.cargo),
      transfer: transferLabel(c.transfer), destination: c.destination || 'Destino no indicado',
      delays: transferDelays(c, reportDay(generatedAt)).map(d => d.days + ' d desde ' + d.label.toLowerCase()).join(' · '),
    }));
  return {
    kind: 'statistics', title: 'Estadísticas de actividad asistencial', generatedAt,
    subtitle: (history.start ? displayDate(history.start) : 'Desde el primer registro') + ' — ' + displayDate(history.end),
    census: [['Pacientes ingresados', current.active], ['Cargo Ictus', current.activeIctus],
      ['Neurología General', current.activeGeneral], ['Estancia media actual', days(current.activeStay)]],
    bedCount: allBeds(census).length,
    activeZones: current.activeZones,
    distributions: censusDistributions(current),
    indicators: indicatorTables(currentIndicators(census,reportDay(generatedAt),settings)),
    planning: [['Previsión de alta', current.forecast.length], ['Posible salida de UI', current.exitUnit.length]],
    forecast: patients(current.forecast), exitUnit: patients(current.exitUnit),
    currentTransfer: current.currentTransfer,
    currentPending: patients(current.currentPending), currentDenied: patients(current.currentDenied),
    history: {
      metrics: [['Ingresos en el periodo', history.admitted], ['Altas efectivas', history.discharged],
        ['Estancia media al alta', days(history.meanStay)], ['Ingresos totales del registro', history.totalAll]],
      staySample: history.staySample, archiveCount: history.archiveCount, legacy: history.legacy,
      cargo: [['Ictus', history.admittedIctus], ['Neurología General', history.admittedGeneral]],
      admissionZones: zones.map(([key, label], i) => ({ key, label, count: history.admissionZones[i].count })),
      transferHistory: transferMetrics.map(([stage, label], i) => ({ stage, label, count: history.transferHistory[i].count })),
      monthly: history.monthly, timeline: history.timeline,
    },
  };
}
