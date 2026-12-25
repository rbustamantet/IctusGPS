import { allBeds, bedCode, change, clockTime, date, diagnosisTitle, riskText, validBed, zone, destinationSelection, transferDestinations } from './model.js';

export const APP_URL = 'https://www.ictusgps.com/www/pase-de-planta/';
export const TOOLS = new Set(['listar_camas', 'obtener_casos_para_resumen', 'registrar_ingreso', 'registrar_evolucion']);
export class InputError extends Error {}
const requireValue = (ok, text) => { if (!ok) throw new InputError(text); };
export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export const specialties = new Set(["Neurología", "Neurocirugía", "Cardiología", "Medicina Interna", "Medicina Intensiva", "Medicina Física y Rehabilitación", "Endocrinología y Nutrición", "Hematología", "Neurorradiología", "Neurorradiología Intervencionista", "Radiodiagnóstico", "Anestesiología y Reanimación", "Medicina de Urgencias", "Medicina Familiar y Comunitaria", "Neumología", "Nefrología", "Digestivo", "Cirugía General", "Cirugía Vascular", "Traumatología", "Geriatría", "Psiquiatría", "Urología", "Oncología", "Reumatología", "Enfermedades Infecciosas", "Otorrinolaringología", "Oftalmología", "Dermatología", "Pediatría", "Ginecología y Obstetricia", "Enfermería", "Cuidados Paliativos", "Especialidad no indicada"]);
function specialty(value, fallback) {
  const label = value === undefined ? fallback : value;
  requireValue(specialties.has(label), 'Indica únicamente una especialidad reconocida, sin nombres de profesionales.');
  return label;
}
const validHour = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
export function safeText(value, max, empty = false) {
  requireValue(typeof value === 'string' && value.length <= max && (empty || value.trim()), 'Texto vacío o demasiado extenso.');
  requireValue(!riskText(value) && !/\b\d{12}\b|\b(?:\+34\s*)?[679]\d{8}\b/.test(value),
    'Posible identificador de paciente. Retíralo y verifica la anonimización.');
  return value.trim();
}
function safeCase(c) {
  for (const text of [c.diagnosis, c.history, c.focus, c.observations, c.destination, ...(c.transferEvents || []).map(e => e.destination), ...(c.evolutions || []).map(e => e.text), ...(c.tasks || []).map(t => t.text)])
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
// Optional flags are explicit current clinical decisions, not inferred from free text.
function planningFields(args, bed) {
  const values = {};
  for (const [parameter, key] of [['vigilancia_especial','vigilance'], ['prevision_alta','dischargeForecast'], ['posible_salida_ui','unitExit']]) {
    const value = args[parameter];
    if (value === undefined) continue;
    requireValue(typeof value === 'boolean', 'Indicador asistencial no válido: ' + parameter + '.');
    requireValue(key !== 'unitExit' || !value || zone(bed) === 'ui', 'La posible salida solo se aplica a la Unidad de Ictus.');
    values[key] = value;
  }
  return values;
}
export function planningResult(c) {
  const selection = destinationSelection(c);
  const reverseStages = { assessment:'pendiente_valoracion', accepted:'pendiente_gestion', pending:'pendiente_gestion', managed:'pendiente_traslado', declined:'denegado', destination:'cambio_destino' };
  return { vigilancia_especial: c.vigilance === true, prevision_alta: c.dischargeForecast === true, posible_salida_ui: c.unitExit === true,
    estado_traslado: reverseStages[c.transfer] || 'sin_traslado',
    destino_traslado: c.destination || '', destino_codigo: selection.code,
    historial_traslado: (c.transferEvents || []).map(e => ({
      estado: reverseStages[e.stage] || e.stage, fecha: e.date || null, destino: e.destination || ''
    })) };

}
function shortDiagnosis(value) {
  const title = diagnosisTitle(safeText(value, 80)).replace(/\s+/g, ' ');
  requireValue(title.length <= 80, 'Resume el diagnóstico principal (máximo 80 caracteres) sin perder información esencial.');
  return title;
}

function checklistResult(c) {
  const tasks = (c.tasks || []).map(t => ({
    id: t.id, texto: t.text, resuelto: t.done === true
  }));
  const open = tasks.filter(t => !t.resuelto).map(t => '- ' + t.texto);
  return {
    contexto_asistencial: c.focus || '',
    pendientes: [c.focus || '', open.length ? 'Pendientes con casillas:\n' + open.join('\n') : ''].filter(Boolean).join('\n\n'),
    pendientes_casillas: tasks
  };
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
      fecha_ingreso: c.admission, cargo: c.cargo, historia: c.history, ...checklistResult(c), ...planningResult(c),
      evoluciones: (c.evolutions || []).map(e => ({ fecha: e.date, hora: clockTime(e.at) || '', ...(specialties.has(e.actor) ? {especialidad:e.actor} : {}), texto: e.text })) };
  }) };
}
// Transfer milestones follow the shared application's stage and destination model.
// Use the actual documented civil date, not the timestamp of this API request.
// Unknown historic dates are null; no missing intermediate stages are fabricated.
const stageCodes = { pendiente_valoracion:'assessment', pendiente_gestion:'accepted', pendiente_traslado:'managed', denegado:'declined' };
const stageRank = { assessment:1, pending:2, accepted:2, managed:3, declined:4 };
function applyTransfers(result, args, bed, actor, initialRevision) {
  if (args.traslados === undefined) return result;
  requireValue(Array.isArray(args.traslados) && args.traslados.length >= 1 && args.traslados.length <= 12, 'Hitos de traslado no válidos.');
  let next = result.next;
  for (const item of args.traslados) {
    requireValue(item && typeof item === 'object' && !Array.isArray(item) &&
      Object.hasOwn(stageCodes,item.estado) && Object.hasOwn(item,'fecha'), 'Estado o fecha de traslado no válidos.');
    const c = next.cases[bed], stage = stageCodes[item.estado];
    requireValue(item.fecha === null || validDate(item.fecha) && item.fecha >= c.admission && item.fecha <= date(),
      'Fecha de traslado no válida. Usa AAAA-MM-DD o null si no consta.');
    const events = c.transferEvents || [];
    const latest = [...events].reverse().find(e => e.stage !== 'destination' && e.date);
    const selection = destinationSelection(c);
    const code = item.destino_codigo ?? selection.code;
    const dest = transferDestinations.find(([key]) => key === code);
    requireValue(!!dest, 'Destino de traslado no válido.');
    const other = code === 'other' ? safeText(item.destino_otro ?? selection.other, 180) : '';
    requireValue(code === 'other' || item.destino_otro === undefined, 'Solo indica destino_otro con código other.');
    const label = code === 'other' ? other : code === 'unspecified' ? '' : dest[1];
    const previous = c.transfer === 'pending' ? 'accepted' : (c.transfer || 'none');
    const sameStage = previous === stage;
    const existing = [...events].reverse().find(e => e.stage === stage);
    if (sameStage && existing) {
      requireValue(item.fecha === null || existing.date === item.fecha || !existing.date,
        'El hito ya tiene otra fecha. Revisa antes de corregirla.');
      if (!existing.date && item.fecha) {
        const earlier = events.slice(0, events.indexOf(existing)).reverse().find(e => e.stage !== 'destination' && e.date);
        requireValue(!earlier || item.fecha >= earlier.date, 'La fecha es anterior a otro hito ya registrado.');
        existing.date = item.fecha;
      }
      if ((c.destination || '') === label) continue;
    }
    requireValue(!latest || item.fecha === null || item.fecha >= latest.date ||
      sameStage && existing?.date === item.fecha, 'Los hitos de traslado deben estar en orden cronológico.');
    requireValue(previous === 'none' || previous === 'declined' || stage === 'assessment' ||
      stageRank[stage] >= stageRank[previous], 'No se retrocede el estado de traslado sin una nueva solicitud explícita.');
    try {
      const transfer = change(next, {action:'transfer', bed, caseId:c.id, stage, destinationCode:code,
        destinationOther:other, historical:true}, actor);
      next = transfer.next;
      const event = next.cases[bed].transferEvents.at(-1);
      event.date = item.fecha;
      // The audit timestamp remains the actual time of registration.
    } catch (error) {
      throw new InputError(error.message || 'No se pudo registrar el hito de traslado.');
    }
  }
  next.revision = initialRevision + 1;
  requireValue(new TextEncoder().encode(JSON.stringify(next)).length <= 220000,
    'Límite de almacenamiento activo alcanzado.');
  return {...result, next};
}

export function writeOperation(name, args, current, actor) {
  requireValue(['registrar_ingreso', 'registrar_evolucion'].includes(name), 'Herramienta desconocida.');
  requireValue(args.anonimizado === true && args.confirmado === true, 'Falta confirmar la ficha o evolución y su anonimización.');
  requireValue(Number.isSafeInteger(args.revision_esperada) && args.revision_esperada === current.revision,
    'El mapa ha cambiado. Consulta las camas y verifica el paciente antes de volver a guardar.');
  const bed = checkedBed(args.cama), existing = current.cases[bed];
  const planning = planningFields(args, bed);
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
    const raw = { ...planning, diagnosis: shortDiagnosis(args.diagnostico), history: safeText(args.historia, 13000),
      observations: safeText(args.observaciones ?? '', 3000, true), admission,
      focus: safeText(args.pendientes ?? '', 5000, true),
      sex: { mujer: 'Mujer', 'varón': 'Varón', 'no indicado': 'No indicado' }[args.sexo], age: args.edad, cargo: args.cargo };
    requireValue(args.evoluciones === undefined || Array.isArray(args.evoluciones) && args.evoluciones.length <= 60, 'Evoluciones no válidas.');
    const evolutions = (args.evoluciones || []).map(e => {
      requireValue(e && (e.fecha === '' || validDate(e.fecha) && e.fecha >= admission && e.fecha <= date()) &&
        (e.hora === '' || e.fecha !== '' && validHour(e.hora)), 'Fecha u hora de evolución no válida. Indica también la fecha de ingreso.');
      return { id: crypto.randomUUID(), date: e.fecha, at: e.hora ? civilInstant(e.fecha, e.hora) : null,
        text: safeText(e.texto, 6000), actor: specialty(e.especialidad, 'Especialidad no indicada') };
    });
    // Adding an explicitly requested bed and admitting its case is one atomic change.
    const prepared = known ? current : { ...change(current, { action: 'addBed', bed }, actor).next, revision: current.revision };
    const result = change(prepared, { action: 'admit', bed, case: raw }, actor);
    result.next.cases[bed].evolutions = evolutions;
    return applyTransfers({ ...result, bed, action: 'admit', caseId: result.next.cases[bed].id }, args, bed, actor, current.revision);
  }
  requireValue(!!existing, 'No hay paciente en esa cama.');
  requireValue(args.traslados === undefined || args.caso_id === existing.id, 'Confirma el identificador del caso antes de registrar un traslado.');
  safeCase(existing);
  const text = safeText(args.texto, 6000), day = args.fecha ?? date(), hour = args.hora ?? clockTime(new Date().toISOString());
  requireValue(validDate(day) && day >= existing.admission && day <= date(), 'Fecha de evolución no válida.');
  const at = civilInstant(day, hour);
  const noteSpecialty = specialty(args.especialidad, 'Neurología');
  const result = change(current, { action: 'evolve', bed, caseId: existing.id, text, date: day, ...planning }, actor);
  result.next.cases[bed].evolutions.at(-1).at = at;
  // Only the visible note attribution is specialized; authenticated audit identity is unchanged.
  result.next.cases[bed].evolutions.at(-1).actor = noteSpecialty;
  const event = [...result.next.recentEvents].reverse().find(e => e.type === 'evolve' && e.caseId === existing.id);
  if (event?.type === 'evolve') event.detail = 'Evolución del ' + day.split('-').reverse().join('/') + ' · ' + hour;
  return applyTransfers({ ...result, bed, action: 'evolve', caseId: existing.id }, args, bed, actor, current.revision);
}

