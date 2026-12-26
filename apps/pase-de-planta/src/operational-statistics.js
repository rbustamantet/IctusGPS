import { allBeds, zone, date, transferDelays } from './model.js';
import { elapsedDays, transferPending } from './statistics.js';

// Assigned service capacity confirmed by the owner: 7 stroke-unit + 21 ward beds.
export const assignedBedCapacity = Object.freeze({ ui: 7, ward: 21, total: 28 });

export const defaultIndicatorSettings = () => ({ stayThresholds: [7, 14, 30], delayThreshold: 2 });
export function indicatorSettings(value = defaultIndicatorSettings()) {
  const thresholds = value?.stayThresholds, delay = value?.delayThreshold;
  if (!Array.isArray(thresholds) || thresholds.length !== 3 ||
      thresholds.some((n, i) => !Number.isInteger(n) || n < 1 || n > 3650 || (i && n <= thresholds[i - 1])) ||
      !Number.isInteger(delay) || delay < 0 || delay > 3650)
    throw new Error('Introduce tres umbrales de estancia crecientes entre 1 y 3650 días y una demora entre 0 y 3650 días.');
  return { stayThresholds: [...thresholds], delayThreshold: delay };
}
const median = values => {
  if (!values.length) return null;
  const ordered = [...values].sort((a,b) => a-b), mid = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[mid] : (ordered[mid-1] + ordered[mid]) / 2;
};
export const indicatorPercent = value => value === null ? '—' :
  value.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' %';
export const indicatorDays = value => value === null ? '—' :
  value.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' d';

export function currentIndicators(census, today = date(), settings = defaultIndicatorSettings(), groups) {
  const config = indicatorSettings(settings), active = Object.values(census.cases);
  const beds = allBeds({ ...census, extra: census.extra || [] });
  const occupancy = [
    ['ui', 'Unidad de Ictus', ['ui']],
    ['ward', 'Planta de Neurología', ['ward']],
    ['own', 'Total de áreas propias', ['ui','ward']],
  ].map(([key,label,areas]) => {
    const capacity = beds.filter(bed => areas.includes(zone(bed))).length;
    const patients = active.filter(c => areas.includes(zone(c.bed)));
    groups?.set('area-' + key, patients);
    const occupied = patients.length;
    return { key, label, occupied, capacity, free: Math.max(0, capacity-occupied),
      percent: capacity ? 100*occupied/capacity : null };
  });
  groups?.set('outside', active.filter(c => !['ui','ward'].includes(zone(c.bed))));
  const stays = active.map(record => ({ record, days: elapsedDays(record.admission,today) }))
    .filter(row => row.days !== null);
  const prolonged = config.stayThresholds.map(threshold => {
    const matches = stays.filter(row => row.days > threshold);
    groups?.set('stay-' + threshold, matches.map(row => row.record));
    const count = matches.length;
    return { threshold, count, percent: stays.length ? 100*count/stays.length : null };
  });
  const pending = active.filter(transferPending);
  const delays = [
    ['assessment','Solicitud', ['assessment','pending','accepted','managed']],
    ['accepted','Aceptación', ['pending','accepted','managed']],
    ['managed','Gestión', ['managed']],
  ].map(([key,label,stages]) => {
    const eligible = pending.filter(c => stages.includes(c.transfer));
    const rows = eligible.map(record => ({ record, delay: transferDelays(record,today).find(d => d.key === key) }));
    const sample = rows.filter(row => Number.isInteger(row.delay?.days) && row.delay.days >= 0);
    const above = sample.filter(row => row.delay.days > config.delayThreshold);
    groups?.set('delay-' + key, sample);
    groups?.set('above-' + key, above);
    groups?.set('eligible-' + key, rows);
    const values = sample.map(row => row.delay.days);
    return { key, label, eligible: eligible.length, sample: values.length,
      missing: eligible.length-values.length, median: median(values),
      above: values.length ? above.length : null };
  });
  const serviceOccupancy = { occupied: active.length, assigned: assignedBedCapacity.total,
    percent: 100 * active.length / assignedBedCapacity.total,
    excess: Math.max(0, active.length-assignedBedCapacity.total) };
  return { settings: config, serviceOccupancy, occupancy, prolonged, validStays: stays.length,
    missingStays: active.length-stays.length, active: active.length, pending: pending.length, delays };
}

// The screen and A4 documents share labels, denominators and missing-data rules.
export function indicatorTables(indicators) {
  const n=indicators;
  return {
    serviceOccupancy: { title:'Ocupación frente a dotación asignada', headers:['Indicador','Resultado'],
      rows:[['Ingresados en todas las ubicaciones',n.serviceOccupancy.occupied],
        ['Camas asignadas al servicio',n.serviceOccupancy.assigned],
        ['Ocupación respecto a dotación',indicatorPercent(n.serviceOccupancy.percent)],
        ['Pacientes por encima de la dotación',n.serviceOccupancy.excess]],
      note:'Total de ingresados, incluidos ectópicos y Urgencias, dividido entre 28 camas asignadas (7 de Unidad de Ictus y 21 de planta). Puede superar el 100 %. La dotación no aumenta al añadir camas al mapa.' },
    occupancy: { title:'Ocupación de las áreas propias', headers:['Área','Ocupadas / camas','Libres','Ocupación'],
      rows:n.occupancy.map(r=>[r.label,r.occupied+' / '+r.capacity,r.free,indicatorPercent(r.percent)]),
      note:'Se calcula sobre las camas registradas de la Unidad de Ictus y la planta. Ectópicos y Urgencias quedan fuera de este porcentaje.' },
    prolonged: { title:'Estancias prolongadas actuales', headers:['Estancia','Pacientes','Porcentaje'],
      rows:n.prolonged.map(r=>['Más de '+r.threshold+' días',n.active && !n.validStays ? '—' : r.count,indicatorPercent(r.percent)]),
      note:'Porcentajes sobre '+n.validStays+' ingresos con fecha válida de '+n.active+' activos. Sin fecha válida: '+n.missingStays+'. Los grupos son acumulativos y no deben sumarse.' },
    delays: { title:'Demora de los traslados pendientes', headers:['Desde','Mediana','Casos > '+n.settings.delayThreshold+' d','Con fecha / casos'],
      rows:n.delays.map(r=>[r.label,indicatorDays(r.median),r.above ?? '—',r.sample+' / '+r.eligible]),
      note:'Días naturales hasta hoy desde los hitos de la solicitud vigente. Solo incluye pacientes aún pendientes. Las medianas y los casos destacados excluyen fechas ausentes o inválidas. Con fecha / casos indica los registros calculables de quienes han alcanzado cada hito.' },
  };
}
