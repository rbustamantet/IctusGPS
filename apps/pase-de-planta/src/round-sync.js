import { prepareOperation, applyOperation, selectionOperation } from './offline-operations.js';

export const hour = 3600000;
export const deadline = (now, ack) => Math.min(now + 8 * hour, Date.parse(ack) + 24 * hour);
export function validWindow(data, now = Date.now()) {
  return data.started <= now && now < data.until && data.until - data.started <= 8 * hour && !data.blocked;
}
export function localChange(data, mutation) {
  if (!validWindow(data)) throw new Error('El pase ha caducado. Identifícate con conexión.');
  const op = prepareOperation(data.census, mutation, data.name);
  const result = applyOperation(data.census, op, data.name, Date.now(), true);
  data.census = result.next;
  data.queue.push(op);
  if (op.action === 'evolve') delete data.drafts[op.caseId];
}
export function localSelection(data, ids) {
  if (!validWindow(data)) throw new Error('El pase ha caducado. Identifícate con conexión.');
  const op = selectionOperation(data.caseIds, ids);
  if (op.add.length || op.remove.length) data.queue.push(op);
  data.caseIds = ids;
}
export function snapshot(row, id, validate) {
  if (!id || row?.userId !== id || !Number.isFinite(Date.parse(row.acceptedAt)))
    throw Object.assign(new Error('Comprueba la cuenta y la autorización del pase.'), {
      response: { status: 403 },
    });
  validate(row.census, row.caseIds);
  if (row.census.resetJob) throw new Error('Limpieza del registro en curso.');
  const active = new Set(Object.values(row.census.cases).map((c) => c.id));
  if (active.size !== Object.keys(row.census.cases).length || row.caseIds.some((x) => !active.has(x)))
    throw new Error('Datos incompletos. Vuelve a sincronizar.');
  // The offline map does not provide any activity log, archive or statistics.
  return { census: { ...row.census, recentEvents: [] }, caseIds: row.caseIds, lastSync: Date.now() };
}

// Do not drop even confirmed requests until a fresh, valid snapshot and all exceptions
// can be committed together. After a lost response the same IDs obtain server receipts.
export async function exchange(data, { fetchSnapshot, send, alive, validate }) {
  const issues = [...data.review];
  const blocked = new Set(issues.map((x) => x.op.caseId).filter(Boolean));
  if (data.queue.length) snapshot(await fetchSnapshot(), data.userId, validate);
  for (const op of data.queue) {
    if (!alive()) return null;
    if (blocked.has(op.caseId)) {
      issues.push({ op, reason: 'Hay un cambio anterior de este ingreso pendiente de revisión.' });
      continue;
    }
    try {
      const result = await send(op);
      if (result?.confirmed !== op.id) throw new Error('Falta la confirmación del servidor.');
    } catch (err) {
      if (err.response?.data?.code !== 'review' && ![400, 413].includes(err.response?.status)) throw err;
      if (op.caseId) blocked.add(op.caseId);
      issues.push({ op, reason: err.message });
    }
  }
  if (!alive()) return null;
  const fresh = snapshot(await fetchSnapshot(), data.userId, validate);
  return { ...fresh, queue: [], review: issues };
}
