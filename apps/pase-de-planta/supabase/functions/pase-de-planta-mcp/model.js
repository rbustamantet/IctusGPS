export const retired = [
  'B4UI8',
  'B447.B',
  'B448.A',
  'B448.B',
  'B449.A',
  'B449.B',
  'B450.A',
  'B450.B',
  'B451.A',
  'B451.B',
];
export const fixed = [
  ...Array.from({ length: 7 }, (_, i) => 'B4UI' + (i + 1)),
  ...Array.from({ length: 15 }, (_, i) => [
    'B' + (442 + i) + '.A',
    'B' + (442 + i) + '.B',
  ])
    .flat()
    .filter(b => !retired.includes(b)),
];
export const zone = b => {
  if (b.startsWith('B4UI')) return 'ui';
  if (fixed.includes(b)) return 'ward';
  // Recognize specialized units before pavilion and emergency classification.
  // Both bare codes (UCRI1) and pavilion-prefixed codes (B4UCRI1) are supported.
  const intermediate = b.match(/^(?:[AB]\d*[.\-/]?)?(UCRI|UCA|URPA)/);
  if (intermediate) return intermediate[1].toLowerCase();
  if (b.startsWith('B')) return 'b';
  if (b.startsWith('A')) return 'a';
  return 'er';
};
export const intermediateZones = ['ucri', 'uca', 'urpa'];
export const zones = [
  ['ui', 'Unidad de Ictus'],
  ['ward', 'Planta de Neurología'],
  ['ucri', 'Ectópicos · UCRI', 'Unidad de Cuidados Respiratorios Intermedios'],
  ['uca', 'Ectópicos · UCA', 'Unidad de Cuidados Críticos de Anestesia'],
  ['urpa', 'Ectópicos · URPA', 'Unidad de Recuperación Postanestésica'],
  ['b', 'Ectópicos · Pabellón B'],
  ['a', 'Ectópicos · Pabellón A'],
  ['er', 'Área de Urgencias'],
];
export const cargoName = c => (c === 'ictus' ? 'Ictus' : 'Neurología General');
export const date = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export function clockTime(timestamp) {
  if (!timestamp) return null;
  const at = new Date(timestamp);
  if (!Number.isFinite(at.getTime())) return null;
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(at);
}
export const evolutionTime = note => clockTime(note?.at);

export const displayDate = x =>
  x ? x.slice(0, 10).split('-').reverse().join('/') : 'No consta';
export const bedCode = s =>
  String(s || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/^([AB]\d{3})[.\/-]?([AB])$/, '$1.$2')
    .replace(/^B4UI[.\/-]?0*(\d+)$/, 'B4UI$1');
// Preserve an existing spelling, but never silently merge two historical beds.
export function resolveBed(state, raw) {
  const key = bedCode(raw);
  const variants = allBeds(state).filter(b => bedCode(b) === key);
  if (variants.includes(raw)) return raw;
  if (variants.length > 1) throw new Error('Código ambiguo. Selecciona la cama exacta en el mapa.');
  return variants[0] || key;
}
function ensureAvailableCode(state, bed) {
  const key = bedCode(bed);
  if (!validBed(key)) throw new Error('Código de cama retirado o no válido.');
  if (allBeds(state).some(b => b !== bed && bedCode(b) === key))
    throw new Error('Hay dos variantes de esta cama. Revisa el mapa antes de ocuparla.');
}
export const validBed = s =>
  /^[A-Z0-9][A-Z0-9.\-/]{0,23}$/.test(s) &&
  !retired.includes(s) &&
  (!s.startsWith('B4UI') || fixed.includes(s));
export const base = () => ({
  revision: 0,
  extra: [],
  cases: {},
  updatedAt: null,
  activitySince: new Date().toISOString(),
  recentEvents: [],
  activityTruncatedAt: null,
});
export const allBeds = s =>
  [...new Set([...fixed, ...s.extra])].sort(
    (a, b) =>
      zones.findIndex(z => z[0] === zone(a)) -
        zones.findIndex(z => z[0] === zone(b)) ||
      a.localeCompare(b, 'es', { numeric: true })
  );
export function sevenDays(end = date()) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(end + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() - 6 + i);
    return d.toISOString().slice(0, 10);
  });
}
export function riskText(s) {
  // Detect common labelled/direct identifiers. This is only an additional safeguard, not anonymization.
  return /\b\d{8}[A-Z]\b|\b[XYZ]\d{7}[A-Z]\b|\b(?:DNI|NIE|NUSS|NUHSA|NHC|Nº\s*historia|n[uú]mero de historia|fecha de nacimiento|F\.\s*Nacimiento|nombre y apellidos|tel[eé]fono|domicilio)\s*[:=]|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/i.test(
    s
  );
}
export const diagnosisTitle = value => String(value ?? '').toLocaleUpperCase('es-ES');
export const transferStages = [
  ['assessment', 'Pendiente de valoración'],
  ['accepted', 'Pendiente de gestión'],
  ['managed', 'Pendiente de traslado'],
];
export const transferDestinations = [
  ['unspecified', 'Sin especificar'],
  ['rehab', 'Rehabilitación'],
  ['clinical_ui', 'Hospital Universitario Virgen de la Victoria (Clínico) · Unidad de Ictus'],
  ['clinical_ward', 'Hospital Universitario Virgen de la Victoria (Clínico) · Planta de Neurología'],
  ['axarquia', 'Hospital de la Axarquía'],
  ['antequera', 'Hospital de Antequera'],
  ['costa_sol', 'Hospital Costa del Sol'],
  ['serrania', 'Hospital de la Serranía (Ronda)'],
  ['other', 'Otros'],
];
export function destinationSelection(c) {
  if (transferDestinations.some(([key]) => key === c?.destinationCode))
    return { code: c.destinationCode, other: c.destinationCode === 'other' ? (c.destination || '') : '' };
  const existing = String(c?.destination || '').trim();
  if (!existing) return { code: 'unspecified', other: '' };
  const fromLabel = transferDestinations.find(([key, label]) => key !== 'other' && key !== 'unspecified' && label === existing);
  return fromLabel ? { code: fromLabel[0], other: '' } : { code: 'other', other: existing };
}
export function transferCycle(c) {
  const events = Array.isArray(c?.transferEvents) ? c.transferEvents : [];
  // A denial closes its own cycle. A later request starts a clean one.
  for (let i=events.length-1;i>=0;i--) {
    if (events[i].stage === 'assessment') return events.slice(i);
    if (events[i].stage === 'declined' && i < events.length-1 &&
        events.slice(i+1).some(event => event.stage !== 'destination')) return events.slice(i+1);
  }
  return events;
}
export function eventDates(c) {
  const dates = {};
  for (const event of transferCycle(c)) {
    if (event.stage === 'declined' || transferStages.some(([stage]) => stage === event.stage)) dates[event.stage] = event.date;
  }
  return dates;
}
export function transferHistoryText(c) {
  return (c.transferEvents || []).map(event =>
    displayDate(event.date) + ' · ' + (event.stage === 'destination' ? 'Cambio de destino' : transferLabel(event.stage)) +
    (event.destination ? ' · ' + event.destination : '')
  ).join('\n');
}
function cleanDestination(m) {
  const key = String(m.destinationCode || '');
  const entry = transferDestinations.find(([code]) => code === key);
  if (!entry) throw new Error('Selecciona un destino de traslado válido.');
  if (key === 'unspecified') return { destinationCode: key, destination: '' };
  if (key !== 'other') return { destinationCode: key, destination: entry[1] };
  const other = String(m.destinationOther || '').trim();
  if (!other || other.length > 180 || riskText(other))
    throw new Error('Especifica otro destino sin identificadores personales (máximo 180 caracteres).');
  return { destinationCode: key, destination: other };
}
// Read older cases and archives through the same checklist without changing
// clinical wording or inferring that a task has been completed.
export function caseTasks(c) {
  const tasks = (Array.isArray(c?.tasks) ? c.tasks : []).map(task => ({ ...task }));
  const focus = String(c?.focus || '').trim();
  if (!focus) return tasks;
  let lines = focus.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length + tasks.length > 30) lines = [focus];
  lines.forEach((text, index) => {
    if (tasks.some(task => task.text.trim() === text)) return;
    let id = 'legacy-focus-' + index;
    while (tasks.some(task => task.id === id)) id += '-copy';
    tasks.push({ id, text, done: false });
  });
  return tasks;
}
// Stable sort by clinical day, then registration time. Do not reorder persisted arrays.
export function orderedEvolutions(c) {
  return [...(c.evolutions || [])].sort((a,b) =>
    String(a.date || '').localeCompare(String(b.date || '')) ||
    (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0));
}
export function summary(c) {
  let out = [
    c.bed +
      ' · ' +
      c.sex +
      (c.age !== null ? ' de ' + c.age + ' años' : '') +
      ' · ' +
      diagnosisTitle(c.diagnosis),
    'Ingreso: ' + displayDate(c.admission) + ' | Cargo: ' + cargoName(c.cargo),
    '\nHISTORIA CLÍNICA\n' + (c.history || 'No consta'),
  ];
  let groups = {};
  for (const e of orderedEvolutions(c)) {
    (groups[e.date] ??= []).push(e);
  }
  if (Object.keys(groups).length)
    out.push(
      '\nEVOLUCIÓN POR DÍAS\n' +
        Object.entries(groups)
          .sort()
          .map(
            ([d, es]) =>
              displayDate(d) + '\n' + es.map(e => '• ' + (evolutionTime(e) || 'Hora no registrada') + ' · ' + e.text).join('\n')
          )
          .join('\n\n')
    );
  out.push(
    '\nPENDIENTES\n' +
      (caseTasks(c).filter(t => !t.done).map(t => '[ ] ' + t.text).join('\n') || 'Sin tareas pendientes.') +
      (c.vigilance ? '\nVigilancia especial indicada por el equipo' : '') +
      (c.dischargeForecast ? '\nPrevisión de alta registrada' : '') +
      (zone(c.bed) === 'ui' && c.unitExit ? '\nPosible salida de Unidad de Ictus registrada' : '') +
      '\n' +
      (c.transfer && c.transfer !== 'none'
        ? 'Traslado: ' +
          transferLabel(c.transfer) +
          (c.destination ? ' · ' + c.destination : ' · Destino no indicado') +
          (transferHistoryText(c) ? '\n' + transferHistoryText(c) : '\nFecha de los hitos no registrada')
        : 'Sin traslado registrado')
  );
  return out.join('\n');
}
export const transferLabel = v =>
  ({
    none: 'Sin traslado',
    assessment: 'Pendiente de valoración',
    pending: 'Pendiente de gestión',
    accepted: 'Pendiente de gestión',
    managed: 'Pendiente de traslado',
    declined: 'Traslado denegado',
  })[v] || 'Sin traslado';
export function cleanCase(raw, existing, bed, actor) {
  const txt = (key, max) => {
    const v = String(raw[key] ?? '').trim();
    if (v.length > max) throw new Error('Campo demasiado extenso: ' + key);
    if (riskText(v))
      throw new Error(
        'Posible identificador directo. Elimina esos datos antes de guardar.'
      );
    return v;
  };
  const diagnosis = diagnosisTitle(txt('diagnosis', 180));
  if (diagnosis.length > 180) throw new Error('Diagnóstico demasiado extenso.');
  if (!diagnosis) throw new Error('Escribe el diagnóstico.');
  const admission = String(raw.admission || '');
  if (
    stayDays(admission, date()) === null
  )
    throw new Error('Fecha de ingreso no válida.');
  const age = raw.age === '' || raw.age == null ? null : Number(raw.age);
  if (age !== null && (!Number.isInteger(age) || age < 0 || age > 120))
    throw new Error('Edad no válida.');
  if (existing && admission !== existing.admission)
    throw new Error(
      'La fecha inicial de ingreso no puede cambiarse en esta edición.'
    );
  return {
    id: existing?.id || crypto.randomUUID(),
    bed,
    sex: ['Varón', 'Mujer', 'No indicado'].includes(raw.sex)
      ? raw.sex
      : 'No indicado',
    age,
    diagnosis,
    admission,
    cargo:
      zone(bed) === 'ui'
        ? 'ictus'
        : raw.cargo === 'ictus'
          ? 'ictus'
          : 'general',
    history: txt('history', 13000),
    focus: '',
    observations: txt('observations', 5000),
    admissionCargo: existing ? existing.admissionCargo || null : (zone(bed) === 'ui' || raw.cargo === 'ictus' ? 'ictus' : 'general'),
    admissionZone: existing ? existing.admissionZone || null : zone(bed),
    vigilance: existing?.vigilance === true,
    vigilanceAt: existing?.vigilanceAt || null,
    dischargeForecast: existing?.dischargeForecast === true,
    dischargeForecastAt: existing?.dischargeForecastAt || null,
    unitExit: zone(bed) === 'ui' && existing?.unitExit === true,
    unitExitAt: zone(bed) === 'ui' ? existing?.unitExitAt || null : null,
    // Transfer workflow is intentionally separate from admission and clinical edits.
    transfer: existing?.transfer || 'none',
    destination: existing?.destination || '',
    ...(existing?.destinationCode ? { destinationCode: existing.destinationCode } : {}),
    transferEvents: Array.isArray(existing?.transferEvents) ? existing.transferEvents : [],
    evolutions: existing?.evolutions || [],
    tasks: caseTasks({ ...existing, focus: raw.focus === undefined ? existing?.focus : txt('focus', 5000) }),
    recoveryHistory: existing?.recoveryHistory || [],
    createdBy: existing?.createdBy || actor,
    updatedBy: actor,
    updatedAt: new Date().toISOString(),
  };
}
// Calendar days, calculated from ISO civil dates (not milliseconds of local time).
export function stayDays(start, end = date()) {
  const valid = value => {
    if (typeof value !== 'string' || value.startsWith('0000-') || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const time = Date.parse(value);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
  };
  return valid(start) && valid(end) && end >= start
    ? Math.round((Date.parse(end) - Date.parse(start)) / 86400000) : null;
}
// Only the current request cycle contributes to delay. Older milestones remain in history.
export function transferDelays(c, today = date()) {
  const labels = [['assessment', 'Solicitud'], ['accepted', 'Aceptación'], ['managed', 'Gestión']];
  if (!['assessment', 'pending', 'accepted', 'managed'].includes(c.transfer)) return [];
  const cycle = transferCycle(c);
  return labels.map(([key, label]) => {
    const event = [...cycle].reverse().find(ev => ev.stage === key);
    const days = stayDays(event?.date, today);
    return { key, label, date: event?.date || null, days };
  }).filter(item => item.days !== null);
}
const activityTypes = ['admit', 'discharge', 'move', 'evolve', 'transfer', 'restore', 'task'];
export const activityGroups = [
  ['admit', 'Nuevos ingresos'],
  ['discharge', 'Altas'],
  ['move', 'Cambios de cama'],
  ['evolve', 'Evoluciones'],
  ['transfer', 'Traslados'],
  ['vigilance', 'Vigilancia especial'],
  ['restore', 'Altas recuperadas'],
  ['task', 'Cambios en pendientes'],
];
export function recentActivity(s, now = Date.now()) {
  return (s.recentEvents || []).filter(event => {
    const at = Date.parse(event.at);
    return Number.isFinite(at) && at >= now - 86400000 && at <= now;
  }).sort((a,b) => b.at.localeCompare(a.at));
}
function recordActivity(previous, next, message, bed, archived, actor) {
  const now = Date.parse(next.updatedAt);
  // Keep the 24-hour feed on the same conditional write as the case; never infer older entries.
  next.activitySince = previous.activitySince || next.updatedAt;
  next.recentEvents = recentActivity(previous, now).reverse();
  next.activityTruncatedAt = previous.activityTruncatedAt || null;
  const type = message.action;
  if (activityTypes.includes(type)) {
    const target = type === 'move' ? resolveBed(next,message.target) : null;
    const c = archived || next.cases[target || bed];
    if (c) {
      let detail = '';
      if (type === 'restore') detail = 'Alta accidental anulada; se conserva el ingreso original';
      if (type === 'task') detail = message.taskAction === 'add' ? 'Pendiente añadido' : message.taskAction === 'remove' ? 'Pendiente retirado' : message.done ? 'Pendiente resuelto' : 'Pendiente reabierto';
      if (type === 'move') detail = 'De ' + bed + ' a ' + target;
      if (type === 'evolve') detail = 'Evolución del ' + displayDate(c.evolutions?.at(-1)?.date) + ' · ' + (evolutionTime(c.evolutions?.at(-1)) || 'Hora no registrada');
      if (type === 'transfer') {
        const event = c.transferEvents?.at(-1);
        detail = event?.stage === 'destination' ? 'Cambio de destino' : transferLabel(event?.stage || c.transfer);
        if (event?.destination) detail += ' · ' + event.destination;
      }
      next.recentEvents.push({
        type, at: next.updatedAt, bed, target, caseId: c.id,
        diagnosis: diagnosisTitle(c.diagnosis), detail,
        actor: String(actor || 'Profesional').slice(0, 120),
      });
    }
  }
  const current = next.cases[bed];
  if (['admit', 'edit', 'evolve', 'planning'].includes(type) && current &&
      Boolean(previous.cases[bed]?.vigilance) !== Boolean(current.vigilance)) {
    next.recentEvents.push({
      type: 'vigilance', at: next.updatedAt, bed, target: null, caseId: current.id,
      diagnosis: diagnosisTitle(current.diagnosis), detail: current.vigilance ? 'Marcada' : 'Retirada',
      actor: String(actor || 'Profesional').slice(0, 120),
    });
  }
  // The journal has its own retention policy, independent of clinical note length.
  while (next.recentEvents.length > 240) {
    const dropped = next.recentEvents.shift();
    next.activityTruncatedAt = dropped.at;
  }
}
function setVigilance(c, newValue, actor) {
  if (newValue === undefined) return; // Preserve compatibility with older sessions.
  if (typeof newValue !== 'boolean') throw new Error('Indicador de vigilancia no válido.');
  if (Boolean(c.vigilance) === newValue) return;
  c.vigilance = newValue;
  c.vigilanceAt = newValue ? date() : null;
  c.updatedBy = actor;
  c.updatedAt = new Date().toISOString();
}
function setPlanning(c, values, actor) {
  for (const flag of ['dischargeForecast', 'unitExit']) {
    const value = values[flag];
    if (value === undefined) continue; // Older clients preserve the saved flags.
    if (typeof value !== 'boolean') throw new Error('Indicador de planificación no válido.');
    if (flag === 'unitExit' && value && zone(c.bed) !== 'ui')
      throw new Error('La posibilidad de salida solo se aplica a la Unidad de Ictus.');
    if (Boolean(c[flag]) === value) continue;
    c[flag] = value;
    c[flag + 'At'] = value ? date() : null;
    c.updatedBy = actor;
    c.updatedAt = new Date().toISOString();
  }
}
export function change(s, m, actor) {
  if (s.resetJob) throw new Error('Hay una limpieza del registro en curso.');
  const next = structuredClone(s);
  for (const c of Object.values(next.cases)) {
    c.tasks = caseTasks(c);
    c.focus = '';
  }
  const bed = resolveBed(next, m.bed),
    old = next.cases[bed],
    exists = allBeds(next).includes(bed);
  let archive = null,
    admission = null;
  if (!validBed(bed)) throw new Error('Código de cama no válido.');
  if (m.action === 'addBed') {
    ensureAvailableCode(next,bed);
    if (exists) throw new Error('La cama ya existe.');
    if (next.extra.length >= 100)
      throw new Error('Límite de camas adicionales.');
    next.extra.push(bed);
  } else if (m.action === 'removeBed') {
    if (!exists || fixed.includes(bed) || old)
      throw new Error('Solo se pueden eliminar camas adicionales vacías.');
    next.extra = next.extra.filter(b => b !== bed);
  } else {
    if (!exists) throw new Error('La cama no existe.');
    if (m.action === 'admit') {
      ensureAvailableCode(next,bed);
      if (old) throw new Error('La cama ya está ocupada.');
      next.cases[bed] = cleanCase(m.case, null, bed, actor);
      setVigilance(next.cases[bed], m.case.vigilance, actor);
      setPlanning(next.cases[bed], m.case, actor);
      admission = next.cases[bed].admission;
    } else {
      if (!old || old.id !== m.caseId)
        throw new Error('El caso de esta cama ha cambiado.');
      if (m.action === 'edit') {
        next.cases[bed] = cleanCase(m.case, old, bed, actor);
        setVigilance(next.cases[bed], m.case.vigilance, actor);
        setPlanning(next.cases[bed], m.case, actor);
      } else if (m.action === 'evolve') {
        const t = String(m.text || '').trim();
        if (!t || t.length > 8000 || riskText(t))
          throw new Error(
            'Evolución vacía, demasiado extensa o con un posible identificador.'
          );
        const d = String(m.date || date());
        if (stayDays(d, date()) === null || d < old.admission)
          throw new Error('Fecha de evolución no válida.');
        old.evolutions.push({
          id: crypto.randomUUID(),
          date: d,
          text: t,
          actor,
          at: new Date().toISOString(),
        });
        old.updatedBy = actor;
        setVigilance(old, m.vigilance, actor);
        setPlanning(old, m, actor);
      } else if (m.action === 'task') {
        if (!Array.isArray(old.tasks)) old.tasks = [];
        if (m.taskAction === 'add') {
          const text = String(m.text || '').trim();
          if (!text || text.length > 300 || riskText(text)) throw new Error('Escribe un pendiente de hasta 300 caracteres sin identificadores.');
          if (old.tasks.length >= 30) throw new Error('Máximo de 30 pendientes por caso. Retira los que ya no necesites.');
          old.tasks.push({id:crypto.randomUUID(),text,done:false,createdAt:new Date().toISOString(),createdBy:actor});
        } else {
          const task=old.tasks.find(t=>t.id===m.taskId);
          if (!task) throw new Error('El pendiente ha cambiado. Actualiza la ficha.');
          if (m.taskAction === 'toggle' && typeof m.done === 'boolean') {
            task.done=m.done;task.updatedAt=new Date().toISOString();task.updatedBy=actor;
          } else if (m.taskAction === 'remove') old.tasks=old.tasks.filter(t=>t.id!==m.taskId);
          else throw new Error('Acción de pendiente no válida.');
        }
        old.updatedAt=new Date().toISOString();old.updatedBy=actor;
      } else if (m.action === 'transfer') {
        const stage = String(m.stage || '');
        if (![...transferStages.map(([key]) => key), 'destination', 'declined'].includes(stage))
          throw new Error('Estado de traslado no válido.');
        const destination = cleanDestination(m);
        const previous = old.transfer || 'none';
        const destinationChanged = old.destination !== destination.destination;
        if (stage === 'destination' && previous === 'none')
          throw new Error('Registra primero la solicitud o un hito de traslado.');
        if (stage === 'declined' && previous === 'none' && m.historical !== true)
          throw new Error('No existe una solicitud de traslado para registrar su denegación.');
        if (!Array.isArray(old.transferEvents)) old.transferEvents = [];
        const recorded = transferCycle(old).some(event => event.stage === stage);
        // Repeat clicks on the same recorded stage must not change its date.
        // A genuine change of destination has its own audit event.
        const newStage = stage !== 'destination' && (stage !== previous || !recorded);
        if (!newStage && !destinationChanged)
          throw new Error('Este hito o destino ya está registrado.');
        old.destination = destination.destination;
        old.destinationCode = destination.destinationCode;
        if (newStage) old.transfer = stage;
        old.transferEvents.push({
          id: crypto.randomUUID(),
          stage: newStage ? stage : 'destination',
          date: date(),
          at: new Date().toISOString(),
          actor,
          destination: old.destination,
        });
        old.updatedBy = actor;
        old.updatedAt = new Date().toISOString();
      } else if (m.action === 'planning') {
        if (!['dischargeForecast', 'unitExit', 'vigilance'].includes(m.flag) || typeof m.value !== 'boolean')
          throw new Error('Indicador de planificación no válido.');
        if (m.flag === 'unitExit' && zone(bed) !== 'ui')
          throw new Error('La posibilidad de salida solo se aplica a la Unidad de Ictus.');
        if ((old[m.flag] === true) !== m.value) {
          old[m.flag] = m.value;
          old[m.flag + 'At'] = m.value ? date() : null;
          old.updatedBy = actor;
          old.updatedAt = new Date().toISOString();
        }
      } else if (m.action === 'move') {
        const dest = resolveBed(next,m.target);
        ensureAvailableCode(next,dest);
        const destinationExists = allBeds(next).includes(dest);
        if (!validBed(dest)) throw new Error('Código de cama de destino no válido.');
        if (m.createTarget === true) {
          if (destinationExists)
            throw new Error('La cama ya existe. Selecciónala en el listado si está libre.');
          if (next.extra.length >= 100)
            throw new Error('Límite de camas adicionales.');
          // The new bed and the move are committed together, never as separate writes.
          next.extra.push(dest);
        } else if (!destinationExists) {
          throw new Error('Selecciona una cama de destino existente o crea una nueva.');
        }
        if (next.cases[dest])
          throw new Error('Selecciona una cama de destino vacía.');
        next.cases[dest] = {
          ...old,
          bed: dest,
          cargo: zone(dest) === 'ui' ? 'ictus' : old.cargo,
          // A planned exit applies to the present admission to the stroke unit only.
          unitExit: zone(bed) === 'ui' && zone(dest) === 'ui' && old.unitExit === true,
          unitExitAt: zone(bed) === 'ui' && zone(dest) === 'ui' ? old.unitExitAt || null : null,
          updatedBy: actor,
        };
        delete next.cases[bed];
      } else if (m.action === 'discharge') {
        archive = {
          ...old,
          diagnosis: diagnosisTitle(old.diagnosis),
          dischargedAt: new Date().toISOString(),
          dischargedBy: actor,
        };
        delete next.cases[bed];
      } else throw new Error('Acción no permitida.');
    }
  }
  for (const c of Object.values(next.cases)) c.diagnosis = diagnosisTitle(c.diagnosis);
  next.revision = s.revision + 1;
  next.updatedAt = new Date().toISOString();
  recordActivity(s, next, m, bed, archive, actor);
  return { next, archive, admission };
}


export function demoData() {
  let s = base();
  const days = sevenDays();
  const counts = {};
  const ectopic = ['UCRI2', 'B1UCA.5', 'URPA3', 'B346.A', 'B355.A', 'A321.B', 'A328.A'];
  for (const bed of ectopic) s = change(s, { action: 'addBed', bed }, 'Demostración').next;
  const empty = ['B4UI2', 'B4UI7', 'B442.B', 'B444.A', 'B447.A', 'B453.B', 'B456.B'];
  const occupied = [...fixed.filter(b => !empty.includes(b)), ...ectopic];
  const strokeExamples = [
    ['Ictus isquémico hemisférico izquierdo', 'Debilidad derecha de inicio brusco. Mejoría parcial durante el ingreso.', 'Pendiente de RM cerebral y evaluación funcional.'],
    ['Ictus lacunar', 'Disartria y torpeza de una mano. Estable desde el ingreso.', 'Pendiente completar estudio vascular.'],
    ['Ictus isquémico cerebeloso', 'Síndrome vestibular central y marcha inestable.', 'Vigilar tolerancia a la movilización.'],
    ['Hemorragia intraparenquimatosa', 'Déficit motor focal. Seguimiento clínico y radiológico.', 'Pendiente neuroimagen de control.'],
    ['Ictus isquémico pontino', 'Síndrome motor con disartria, evolución estable.', 'Pendiente valoración de rehabilitación.'],
    ['AIT de repetición', 'Episodios transitorios de focalidad con recuperación completa.', 'Pendiente completar estudio etiológico.'],
  ];
  const generalExamples = [
    ['Epilepsia focal', 'Episodios de desconexión. Sin recurrencias en la última observación.', 'Pendiente EEG prolongado.'],
    ['Esclerosis múltiple en estudio', 'Alteración visual y parestesias. Estudio de lesiones desmielinizantes.', 'Pendiente informe de RM.'],
    ['Miastenia gravis', 'Fatigabilidad fluctuante y síntomas bulbares. Vigilancia neurológica.', 'Pendiente reevaluación de deglución.'],
    ['Polirradiculoneuropatía aguda', 'Debilidad de extremidades y arreflexia. Estudio diagnóstico en curso.', 'Pendiente neurofisiología y valoración funcional.'],
    ['Síndrome confusional', 'Fluctuación de atención en contexto de ingreso hospitalario.', 'Pendiente reevaluación clínica.'],
    ['Cefalea a estudio', 'Cefalea reciente, exploración sin nuevos déficits.', 'Pendiente estudio complementario.'],
    ['Vértigo de origen central en estudio', 'Inestabilidad y episodios de vértigo. Evolución favorable.', 'Pendiente completar neuroimagen.'],
    ['Neuropatía periférica', 'Parestesias distales y dificultad para caminar.', 'Pendiente informe neurofisiológico.'],
    ['Parkinsonismo a estudio', 'Enlentecimiento motor y dificultad para la marcha.', 'Pendiente evaluación funcional.'],
    ['Encefalitis en estudio', 'Alteración de memoria y episodios de desorientación.', 'Pendiente resultados del estudio de LCR.'],
    ['Diplopía binocular', 'Alteración de la motilidad ocular de inicio reciente.', 'Pendiente estudio de pares craneales.'],
    ['Mielopatía en estudio', 'Dificultad progresiva de la marcha.', 'Pendiente informe de RM medular.'],
  ];
  for (let i = 0; i < occupied.length; i++) {
    const bed = occupied[i];
    const cargo = zone(bed) === 'ui' || i % 3 === 0 ? 'ictus' : 'general';
    let [diagnosis, history, focus] = (cargo === 'ictus' ? strokeExamples : generalExamples)[i % (cargo === 'ictus' ? strokeExamples.length : generalExamples.length)];
    if (bed === 'B4UI1') [diagnosis, history, focus] = ['Ictus isquémico', 'Ejemplo de ficha ilustrativa. Recuperación parcial de la fuerza.', 'Pendiente de valoración de rehabilitación.'];
    if (bed === 'B443.B') [diagnosis, history, focus] = ['Epilepsia', 'Ejemplo de caso clínico inventado.', 'Pendiente de evolución.'];
    const admission = days[i % days.length];
    s = change(s, { action: 'admit', bed, case: {
      diagnosis: diagnosis + ' (ejemplo ficticio)', sex: i % 2 ? 'Varón' : 'Mujer',
      age: 39 + (i * 13) % 46, cargo: bed === 'B443.B' ? 'general' : cargo,
      admission, history: 'Caso ficticio. ' + history, focus, observations: '',
    } }, 'Demostración').next;
    counts[admission] = (counts[admission] || 0) + 1;
    const caseId = s.cases[bed].id;
    if (i % 3 === 1) s = change(s, { action: 'evolve', bed, caseId, date: days[6],
      text: 'Evolución ficticia: sin cambios neurológicos relevantes. Continúa pendiente de reevaluación.' }, 'Demostración').next;
    if (bed === 'B4UI1' || i === 9 || i === 16 || bed === 'UCRI2') s = change(s, {
      action: 'transfer', bed, caseId, stage: 'assessment',
      destinationCode: bed === 'UCRI2' ? 'clinical_ward' : 'rehab',
    }, 'Demostración').next;
  }
  return { s, archive: [], selected: [], counts };
}

export function datasetTable(prefix, generation) {
  return generation ? prefix + '_' + generation : prefix;
}
export function beginReset(s, mode, id, actor) {
  if (s.resetJob) throw new Error('Ya hay una limpieza en curso.');
  if (!['admissions', 'map'].includes(mode)) throw new Error('Tipo de limpieza no válido.');
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error('Identificador de limpieza no válido.');
  return {
    ...s,
    cases: {},
    recentEvents: [],
    activitySince: new Date().toISOString(),
    activityTruncatedAt: null,
    extra: mode === 'map' ? [] : [...s.extra],
    generation: id,
    resetJob: { id, mode, previousGeneration: s.generation || null, phase: 'archive', actor },
    revision: s.revision + 1,
    updatedAt: new Date().toISOString(),
  };
}





export function restoreCase(state, archived, target, actor) {
  if (state.resetJob) throw new Error('Hay una limpieza del registro en curso.');
  const bed=resolveBed(state,target);
  ensureAvailableCode(state,bed);
  if (!archived?.id || !archived.dischargedAt) throw new Error('Alta archivada no válida.');
  if (!validBed(bed) || !allBeds(state).includes(bed)) throw new Error('Selecciona una cama existente.');
  if (state.cases[bed]) throw new Error('La cama de destino ya está ocupada.');
  if (Object.values(state.cases).some(c=>c.id===archived.id)) throw new Error('Este ingreso ya está activo.');
  const next=structuredClone(state), record=structuredClone(archived), at=new Date().toISOString();
  const previous={dischargedAt:record.dischargedAt,dischargedBy:record.dischargedBy || '',bed:record.bed,recoveredAt:at,recoveredBy:actor};
  delete record.dischargedAt;delete record.dischargedBy;
  next.cases[bed]={...record,bed,cargo:zone(bed)==='ui'?'ictus':record.cargo,
    unitExit:zone(bed)==='ui' && zone(record.bed)==='ui' && record.unitExit===true,
    unitExitAt:zone(bed)==='ui' && zone(record.bed)==='ui' ? record.unitExitAt || null : null,
    recoveryHistory:[...(record.recoveryHistory || []),previous],updatedAt:at,updatedBy:actor};
  next.revision=state.revision+1;next.updatedAt=at;
  recordActivity(state,next,{action:'restore'},bed,null,actor);
  return {next,archiveId:archived.id};
}
