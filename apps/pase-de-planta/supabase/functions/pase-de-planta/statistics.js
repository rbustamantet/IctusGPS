import { zone, zones, date, sevenDays } from './model.js';

export const madridDay = timestamp => {
  if (!timestamp) return null;
  const d = new Date(timestamp);
  if (!Number.isFinite(d.getTime())) return null;
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
};
const validDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
export const elapsedDays = (start, end) => validDay(start) && validDay(end) && end >= start
  ? Math.round((Date.parse(end) - Date.parse(start)) / 86400000) : null;
const average = values => {
  const valid = values.filter(v => v !== null);
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
};
export const transferPending = c => ['assessment', 'pending', 'accepted', 'managed'].includes(c.transfer);
export const transferMetrics = [
  ['assessment', 'Solicitudes de valoración'],
  ['accepted', 'Aceptados'],
  ['managed', 'Gestionados'],
  ['destination', 'Cambios de destino'],
  ['declined', 'Denegados'],
];
export const statsArchiveRow = c => ({
  id: c.id,
  bed: c.bed,
  cargo: c.cargo,
  admission: c.admission,
  admissionCargo: c.admissionCargo || null,
  admissionZone: c.admissionZone || null,
  dischargedAt: c.dischargedAt,
  transferEvents: Array.isArray(c.transferEvents)
    ? c.transferEvents.map(event => ({ stage: event.stage, date: event.date })) : [],
});
export const zoneBreakdown = (rows, getZone = c => zone(c.bed)) =>
  zones.map(([key, label]) => ({ key, label, count: rows.filter(c => getZone(c) === key).length }));

export function calculateStatistics(active, archived, start, end, today = date()) {
  const inPeriod = d => validDay(d) && (!start || d >= start) && d <= end;
  const all = [...new Map([...archived, ...active].map(c => [c.id, c])).values()];
  const admitted = all.filter(c => inPeriod(c.admission));
  const discharged = archived.filter(c => inPeriod(madridDay(c.dischargedAt)));
  const currentPending = active.filter(transferPending);
  const currentDenied = active.filter(c => c.transfer === 'declined');
  const forecast = active.filter(c => c.dischargeForecast === true);
  const exitUnit = active.filter(c => zone(c.bed) === 'ui' && c.unitExit === true);
  const historicalCargo = c => c.admissionCargo || c.cargo;
  const historicalZone = c => c.admissionZone || zone(c.bed);
  const daily = new Map();
  for (const c of admitted) daily.set(c.admission, (daily.get(c.admission) || 0) + 1);
  // Fill short daily series, aggregate long periods by calendar month.
  const first = start || [...daily.keys()].sort()[0] || end;
  const span = elapsedDays(first, end);
  let timeline;
  let monthly = span !== null && span > 62;
  if (monthly) {
    const months = new Map();
    for (const [d, count] of daily) {
      const m = d.slice(0, 7);
      months.set(m, (months.get(m) || 0) + count);
    }
    const lastMonth = end.slice(0, 7);
    let cursor = first.slice(0, 7);
    while (cursor <= lastMonth && months.size < 240) {
      if (!months.has(cursor)) months.set(cursor, 0);
      const d = new Date(cursor + '-01T12:00:00Z');
      d.setUTCMonth(d.getUTCMonth() + 1);
      cursor = d.toISOString().slice(0, 7);
    }
    timeline = [...months].sort().map(([day, total]) => ({ day, total }));
  } else {
    timeline = Array.from({ length: (span ?? 0) + 1 }, (_, i) => {
      const day = new Date(Date.parse(first) + i * 86400000).toISOString().slice(0, 10);
      return { day, total: daily.get(day) || 0 };
    });
  }
  const transferEvents = all.flatMap(c => (c.transferEvents || []).filter(event => inPeriod(event.date)));
  return {
    active: active.length, totalAll: all.length, admitted: admitted.length, discharged: discharged.length,
    meanStay: average(discharged.map(c => elapsedDays(c.admission, madridDay(c.dischargedAt)))),
    staySample: discharged.filter(c => elapsedDays(c.admission, madridDay(c.dischargedAt)) !== null).length,
    activeStay: average(active.map(c => elapsedDays(c.admission, today))),
    activeZones: zoneBreakdown(active),
    admissionZones: zoneBreakdown(admitted, historicalZone),
    activeIctus: active.filter(c => c.cargo === 'ictus').length,
    activeGeneral: active.filter(c => c.cargo === 'general').length,
    admittedIctus: admitted.filter(c => historicalCargo(c) === 'ictus').length,
    admittedGeneral: admitted.filter(c => historicalCargo(c) === 'general').length,
    legacy: admitted.filter(c => !c.admissionCargo || !c.admissionZone).length,
    timeline, monthly,
    currentPending, currentDenied, forecast, exitUnit,
    plannedTotal: new Set([...forecast, ...exitUnit].map(c => c.id)).size,
    currentTransfer: [
      ['assessment', 'Pendientes de valoración', ['assessment']],
      ['pending', 'Pendientes de gestión', ['pending', 'accepted']],
      ['awaiting_transfer', 'Pendientes de traslado', ['managed']],
      ['declined', 'Denegados', ['declined']],
    ].map(([stage, label, statuses]) => ({
      stage, label, count: active.filter(c => statuses.includes(c.transfer)).length,
    })),
    transferHistory: transferMetrics.map(([stage, label]) => ({
      stage, label, count: transferEvents.filter(event => event.stage === stage).length,
    })),
  };
}


