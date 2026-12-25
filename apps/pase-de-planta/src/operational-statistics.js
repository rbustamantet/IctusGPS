import { allBeds, zone, date, transferDelays } from './model.js';
import { elapsedDays, transferPending } from './statistics.js';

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

export function currentIndicators(census, today = date(), settings = defaultIndicatorSettings()) {
  const config = indicatorSettings(settings), active = Object.values(census.cases);
  const beds = allBeds({ ...census, extra: census.extra || [] });
  const occupancy = [
    ['ui', 'Unidad de Ictus', ['ui']],
    ['ward', 'Planta de Neurología', ['ward']],
    ['own', 'Total de áreas propias', ['ui','ward']],
  ].map(([key,label,areas]) => {
    const capacity = beds.filter(bed => areas.includes(zone(bed))).length;
    const occupied = active.filter(c => areas.includes(zone(c.bed))).length;
    return { key, label, occupied, capacity, free: Math.max(0, capacity-occupied),
      percent: capacity ? 100*occupied/capacity : null };
  });
  const stays = active.map(c => elapsedDays(c.admission,today)).filter(n => n !== null);
  const prolonged = config.stayThresholds.map(threshold => {
    const count = stays.filter(n => n > threshold).length;
    return { threshold, count, percent: stays.length ? 100*count/stays.length : null };
  });
  const pending = active.filter(transferPending);
  const delays = [
    ['assessment','Solicitud', ['assessment','pending','accepted','managed']],
    ['accepted','Aceptación', ['pending','accepted','managed']],
    ['managed','Gestión', ['managed']],
  ].map(([key,label,stages]) => {
    const eligible = pending.filter(c => stages.includes(c.transfer));
    const values = eligible.map(c => transferDelays(c,today).find(d=>d.key===key)?.days)
      .filter(n => Number.isInteger(n) && n >= 0);
    return { key, label, eligible: eligible.length, sample: values.length,
      missing: eligible.length-values.length, median: median(values),
      above: values.length ? values.filter(n => n > config.delayThreshold).length : null };
  });
  return { settings: config, occupancy, prolonged, validStays: stays.length,
    missingStays: active.length-stays.length, active: active.length, pending: pending.length, delays };
}

// The screen and A4 documents share labels, denominators and missing-data rules.
export function indicatorTables(indicators) {
  const n=indicators;
  return {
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
