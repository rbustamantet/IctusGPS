// Shared by the browser and the Edge function. Only an admission ID identifies a patient.
import { change, caseTasks, zone } from './model.js';

const flags = ['vigilance', 'dischargeForecast', 'unitExit'];
export const fieldNames = {
  vigilance: 'Vigilancia especial',
  dischargeForecast: 'Previsión de alta',
  unitExit: 'Salida de la unidad',
  history: 'Historia',
  observations: 'Observaciones',
  diagnosis: 'Diagnóstico',
  age: 'Edad',
  sex: 'Sexo',
  cargo: 'Cargo',
};
const fields = Object.keys(fieldNames);
const uuid = (value) =>
  typeof value === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const val = (c, k) => (flags.includes(k) ? !!c[k] : (c[k] ?? null));
const fail = (message) => {
  throw new Error(message);
};
const episode = (s, id) =>
  Object.values(s.cases).find((c) => c.id === id) ||
  fail('El ingreso ya no está activo. Comprueba el alta. No se ha enviado el cambio a otra cama.');

// The history is append-only. A pending stage must reference the same last event,
// even after a destination change or a new request with the same status.
function transferVersion(c) {
  const events = c.transferEvents || [];
  const last = events.at(-1);
  return JSON.stringify([c.transfer || 'none', c.destinationCode || '', c.destination || '',
    events.length, last?.id, last?.at, last?.date, last?.stage]);
}
const clinicalDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function prepareOperation(s, m, actor) {
  const c = episode(s, m.caseId);
  if (c.bed !== m.bed) fail('Vuelve a abrir la ficha del ingreso.');
  if (!['edit', 'task', 'evolve', 'transfer'].includes(m.action)) fail('Esta acción requiere el registro en línea.');
  const result = change(s, m, actor).next.cases[c.bed];
  const op = {
    id: crypto.randomUUID(),
    action: m.action,
    caseId: c.id,
    bed: c.bed,
    at: new Date().toISOString(),
  };
  if (m.action === 'transfer') {
    return {
      ...op,
      stage: result.transferEvents.at(-1).stage,
      destinationCode: result.destinationCode,
      destination: result.destination,
      version: transferVersion(c),
    };
  }
  if (m.action === 'task') {
    if (m.taskAction === 'add') return { ...op, taskAction: 'add', text: result.tasks.at(-1).text };
    const task = caseTasks(c).find((t) => t.id === m.taskId);
    return {
      ...op,
      taskAction: m.taskAction,
      taskId: m.taskId,
      text: task.text,
      done: m.done,
      previous: task.done,
      stamp: task.updatedAt || null,
    };
  }
  op.edits = {};
  for (const k of m.action === 'edit' ? fields : flags) {
    if (val(c, k) !== val(result, k)) op.edits[k] = { before: val(c, k), after: val(result, k) };
  }
  if (m.action === 'evolve') Object.assign(op, { date: m.date, text: result.evolutions.at(-1).text });
  return op;
}

export function selectionOperation(before, after) {
  return {
    id: crypto.randomUUID(),
    action: 'selection',
    at: new Date().toISOString(),
    add: after.filter((id) => !before.includes(id)),
    remove: before.filter((id) => !after.includes(id)),
  };
}

// The server runs this again against the latest census, never trusting a client's projected state.
export function applyOperation(s, op, actor, now = Date.now(), local = false) {
  const at = Date.parse(op?.at);
  if (
    !uuid(op?.id) ||
    !uuid(op.caseId) ||
    !Number.isFinite(at) ||
    new Date(at).toISOString() !== op.at ||
    at > now + 300000
  )
    fail('Identificador u hora de redacción no válidos. Comprueba el reloj.');
  const c = episode(s, op.caseId);
  const m = { action: op.action, caseId: c.id, bed: c.bed };
  if (op.action === 'task') {
    if (op.taskAction === 'remove') {
      const t = caseTasks(c).find((t) => t.id === op.taskId);
      if (!t || t.text !== op.text || t.done !== op.previous || (t.updatedAt || null) !== op.stamp)
        fail('El equipo modificó o retiró la tarea. No se ha eliminado ningún pendiente.');
      Object.assign(m, { taskAction: 'remove', taskId: t.id });
    } else if (op.taskAction === 'toggle') {
      const t = caseTasks(c).find((t) => t.id === op.taskId);
      if (
        !t ||
        t.text !== op.text ||
        typeof op.done !== 'boolean' ||
        (t.done !== op.done && (t.done !== op.previous || (t.updatedAt || null) !== op.stamp))
      )
        fail('El equipo modificó o retiró la tarea. Revisa su estado.');
      Object.assign(m, { taskAction: 'toggle', taskId: t.id, done: op.done });
    } else if (op.taskAction === 'add' && typeof op.text === 'string') {
      if (caseTasks(c).some((t) => t.id === op.id)) fail('Comprueba si ya existe la tarea.');
      Object.assign(m, { taskAction: 'add', text: op.text });
    } else fail('Acción de tarea no admitida en el pase.');
  } else if (op.action === 'transfer') {
    if (op.version !== transferVersion(c) || c.transferEvents?.some((event) => event.id === op.id))
      fail('El equipo modificó el traslado. Revisa los hitos y el destino.');
    const day = clinicalDay.format(at);
    if (day < c.admission || day < (c.transferEvents?.at(-1)?.date || ''))
      fail('La fecha del traslado es anterior al ingreso o al último hito.');
    Object.assign(m, { stage: op.stage, destinationCode: op.destinationCode, destinationOther: op.destination });
  } else if (op.action === 'evolve' || op.action === 'edit') {
    const patch = {};
    for (const [k, v] of Object.entries(op.edits)) {
      if (
        !(op.action === 'edit' ? fields : flags).includes(k) ||
        (flags.includes(k) && typeof v.after !== 'boolean')
      )
        fail('Campo no permitido.');
      if (k === 'unitExit' && zone(c.bed) !== 'ui') fail('El paciente ya no está en la Unidad de Ictus.');
      if (k === 'cargo' && c.bed !== op.bed) fail('El paciente ha cambiado de cama. Revisa el cargo.');
      if (val(c, k) !== v.before && val(c, k) !== v.after)
        fail('El equipo ha modificado el campo «' + fieldNames[k] + '».');
      patch[k] = v.after;
    }
    if (op.action === 'edit') m.case = { ...c, ...patch };
    else {
      if (typeof op.text !== 'string' || typeof op.date !== 'string' || !op.date)
        fail('Evolución incompleta.');
      Object.assign(m, patch, { text: op.text, date: op.date });
    }
  } else fail('Esta operación requiere conexión.');
  const next = change(s, m, actor).next,
    updated = next.cases[c.bed];
  if (op.action === 'transfer') {
    const event = updated.transferEvents.at(-1);
    if (event.destination !== op.destination || event.stage !== op.stage)
      fail('Comprueba el hito y el destino del traslado.');
    // Preserve the local event ID for a second queued stage and the date of the
    // action for activity reports, even if the device reconnects after midnight.
    if (!local) event.registeredAt = event.at;
    event.id = op.id;
    event.at = op.at;
    event.date = clinicalDay.format(at);
  }
  if (op.action === 'evolve') {
    const note = updated.evolutions.at(-1);
    if (local) note.localOnly = true;
    else note.registeredAt = note.at;
    note.at = op.at;
    note.id = op.id;
  }
  if (op.action === 'task' && op.taskAction === 'add') updated.tasks.at(-1).id = op.id;
  if (op.action === 'task' && op.taskAction === 'toggle') {
    // A following offline toggle can identify the exact preceding edit, even after a retry.
    const task = updated.tasks.find((t) => t.id === op.taskId);
    task.updatedAt = op.at;
  }
  return { next, bed: c.bed };
}
