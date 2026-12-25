import { allBeds, bedCode, change, clockTime, date, diagnosisTitle, riskText, validBed, zone } from './model.js';

export const APP_URL = 'https://www.ictusgps.com/www/pase-de-planta/';
export const TOOLS = new Set(['listar_camas', 'obtener_casos_para_resumen', 'registrar_ingreso', 'registrar_evolucion']);
export class InputError extends Error {}
const requireValue = (ok, text) => { if (!ok) throw new InputError(text); };
export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
const validHour = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
export function safeText(value, max, empty = false) {
  requireValue(typeof value === 'string' && value.length <= max && (empty || value.trim()), 'Texto vacío o demasiado extenso.');
  requireValue(!riskText(value) && !/\b\d{12}\b|\b(?:\+34\s*)?[679]\d{8}\b/.test(value),
    'Posible identificador de paciente. Retíralo y verifica la anonimización.');
  return value.trim();
}
function safeCase(c) {
  for (const text of [c.diagnosis, c.history, c.focus, c.observations, ...(c.evolutions || []).map(e => e.text)])
    safeText(text || '', 18000, true);
}
// Store the supplied civil time as an instant so the existing web/PDF renders HH:MM.
// Reject nonexistent DST times rather than silently shifting the supplied hour.
export function civilInstant(day, time) {
  requireValue(validDate(day) && validHour(time), 'Fecha u hora no válida. Usa AAAA-MM-DD y HH:MM.');
  const desired = Date.parse(day + 'T' + time + ':00Z');
  const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  let at = desired;
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(at)).map(p => [p.type, p.value]));
    const represented = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`);
    if (represented === desired) return new Date(at).toISOString();
    at += desired - represented;
  }
  throw new InputError('La hora indicada no existe en esa fecha. Comprueba el cambio horario.');
}
function checkedBed(raw) {
  const bed = bedCode(raw).replace(/^B4UI[.\-]?0*(\d+)$/, 'B4UI$1');
  requireValue(validBed(bed), 'Código de cama no válido o retirado del mapa.');
  return bed;
}
export function readOperation(name, args, current) {
  requireValue(TOOLS.has(name), 'Herramienta desconocida.');
  const meta = { aplicacion: 'Pase de Planta', url: APP_URL, fecha: date(), revision: current.revision };
  if (name === 'listar_camas') return { ...meta, camas: allBeds(current).map(bed => {
    const c = current.cases[bed];
    return { cama: bed, zona: zone(bed), ocupada: !!c, cargo: c?.cargo || (zone(bed) === 'ui' ? 'ictus' : null),
      ...(c ? { caso_id: c.id } : {}) };
  }) };
  requireValue(args.anonimizado === true, 'Confirma que los datos son anónimos o ficticios.');
  if (name !== 'obtener_casos_para_resumen') return null;
  const bed = args.cama === undefined ? null : checkedBed(args.cama);
  requireValue(!bed || current.cases[bed], 'No hay paciente en esa cama.');
  const chosen = bed ? [current.cases[bed]] : Object.values(current.cases);
  return { ...meta, casos: chosen.map(c => {
    safeCase(c);
    return { cama: c.bed, caso_id: c.id, sexo: c.sex, edad: c.age, diagnostico: diagnosisTitle(c.diagnosis),
      fecha_ingreso: c.admission, cargo: c.cargo, historia: c.history, pendientes: c.focus || '',
      evoluciones: (c.evolutions || []).map(e => ({ fecha: e.date, hora: clockTime(e.at) || '', texto: e.text })) };
  }) };
}
export function writeOperation(name, args, current, actor) {
  requireValue(['registrar_ingreso', 'registrar_evolucion'].includes(name), 'Herramienta desconocida.');
  requireValue(args.anonimizado === true && args.confirmado === true, 'Falta confirmar la ficha o evolución y su anonimización.');
  requireValue(Number.isSafeInteger(args.revision_esperada) && args.revision_esperada === current.revision,
    'El mapa ha cambiado. Consulta las camas y verifica el paciente antes de volver a guardar.');
  const bed = checkedBed(args.cama), existing = current.cases[bed];
  requireValue(!args.caso_id || existing?.id === args.caso_id, 'El paciente de esa cama ha cambiado.');
  if (name === 'registrar_ingreso') {
    requireValue(!existing, 'Cama ocupada. No se ha sobrescrito ningún paciente.');
    const known = allBeds(current).includes(bed);
    requireValue(known || args.crear_cama === true, 'La cama no existe. Confirma su creación antes de continuar.');
    requireValue(['mujer', 'varón', 'no indicado'].includes(args.sexo) &&
      (args.edad === null || Number.isInteger(args.edad) && args.edad >= 0 && args.edad <= 120) &&
      ['ictus', 'general'].includes(args.cargo), 'Sexo, edad o cargo no válidos.');
    const admission = args.fecha_ingreso ?? date();
    requireValue(validDate(admission) && admission <= date(), 'Fecha de ingreso no válida.');
    const raw = { diagnosis: safeText(args.diagnostico, 180), history: safeText(args.historia, 13000),
      observations: safeText(args.observaciones ?? '', 3000, true), admission,
      focus: safeText(args.pendientes ?? '', 5000, true),
      sex: { mujer: 'Mujer', 'varón': 'Varón', 'no indicado': 'No indicado' }[args.sexo], age: args.edad, cargo: args.cargo };
    requireValue(args.evoluciones === undefined || Array.isArray(args.evoluciones) && args.evoluciones.length <= 60, 'Evoluciones no válidas.');
    const evolutions = (args.evoluciones || []).map(e => {
      requireValue(e && (e.fecha === '' || validDate(e.fecha) && e.fecha >= admission && e.fecha <= date()) &&
        (e.hora === '' || e.fecha !== '' && validHour(e.hora)), 'Fecha u hora de evolución no válida. Indica también la fecha de ingreso.');
      return { id: crypto.randomUUID(), date: e.fecha, at: e.hora ? civilInstant(e.fecha, e.hora) : null,
        text: safeText(e.texto, 6000), actor };
    });
    // Adding an explicitly requested bed and admitting its case is one atomic change.
    const prepared = known ? current : { ...change(current, { action: 'addBed', bed }, actor).next, revision: current.revision };
    const result = change(prepared, { action: 'admit', bed, case: raw }, actor);
    result.next.cases[bed].evolutions = evolutions;
    return { ...result, bed, action: 'admit', caseId: result.next.cases[bed].id };
  }
  requireValue(!!existing, 'No hay paciente en esa cama.');
  safeCase(existing);
  const text = safeText(args.texto, 6000), day = args.fecha ?? date(), hour = args.hora ?? clockTime(new Date().toISOString());
  requireValue(validDate(day) && day >= existing.admission && day <= date(), 'Fecha de evolución no válida.');
  const at = civilInstant(day, hour);
  const result = change(current, { action: 'evolve', bed, caseId: existing.id, text, date: day }, actor);
  result.next.cases[bed].evolutions.at(-1).at = at;
  const event = result.next.recentEvents.at(-1);
  if (event?.type === 'evolve') event.detail = 'Evolución del ' + day.split('-').reverse().join('/') + ' · ' + hour;
  return { ...result, bed, action: 'evolve', caseId: existing.id };
}
