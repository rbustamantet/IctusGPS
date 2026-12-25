import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import { APP_URL, InputError, TOOLS, readOperation, writeOperation, planningResult } from './operations.js';
import { PRIVACY_NOTICE_VERSION } from './privacy.js';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } });
const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const reply = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers });
const hash = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(value))), b => b.toString(16).padStart(2, '0')).join('');
function checked(result: any) {
  if (result.error) {
    const code = result.error.code;
    if (code === '40001') throw new InputError('El mapa ha cambiado. Consulta las camas y verifica el paciente antes de guardar.');
    if (code === '42501') throw new InputError('Conexión no autorizada, retirada o aviso de confidencialidad no confirmado.');
    throw new Error('storage');
  }
  return result.data;
}
const state = async () => checked(await admin.from('pdp_census').select('state').eq('id', true).single()).state;
export async function handle(request: Request) {
  if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405);
  // Only authenticated server-to-server requests. No browser CORS or public-key access.
  if (request.headers.has('Origin')) return reply({ error: 'Solo conexión del complemento.' }, 403);
  const token = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) return reply({ error: 'Identificación del complemento requerida.' }, 401);
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 100000) return reply({ error: 'Solicitud demasiado extensa.' }, 413);
    let envelope;
    try { envelope = JSON.parse(raw); } catch { return reply({ error: 'Solicitud no válida.' }, 400); }
    const { userId, email, name, args = {} } = envelope;
    if (typeof userId !== 'string' || !userId || userId.length > 200 || typeof email !== 'string' || email.length > 254 ||
      !TOOLS.has(name) || !args || typeof args !== 'object' || Array.isArray(args))
      return reply({ error: 'Solicitud no válida.' }, 400);
    const tokenHash = await hash(token);
    const identity = checked(await admin.rpc('pdp_connector_identity', { p_hash: tokenHash, p_site_user: userId, p_email: email.toLowerCase() }));
    let current = await state();
    const read = readOperation(name, args, current);
    if (read) return reply(read);
    if (args.confirmado !== true || args.anonimizado !== true) throw new InputError('Confirma la ficha o evolución y que los datos son anónimos o ficticios.');
    // Stable operation ID makes a transport retry idempotent, including after a lost response.
    const fingerprint = await hash(JSON.stringify([identity.user_id, name, Object.entries(args).sort(([a], [b]) => a.localeCompare(b))]));
    const requestId = `${fingerprint.slice(0, 8)}-${fingerprint.slice(8, 12)}-4${fingerprint.slice(13, 16)}-8${fingerprint.slice(17, 20)}-${fingerprint.slice(20, 32)}`;
    const receipt = checked(await admin.from('pdp_receipts').select('user_id,fingerprint').eq('id', requestId).maybeSingle());
    if (receipt) {
      if (receipt.user_id !== identity.user_id || receipt.fingerprint !== fingerprint) throw new InputError('Solicitud duplicada no válida.');
      return reply({ guardado: true, repetido: true, aplicacion: 'Pase de Planta', url: APP_URL,
        cama: args.cama, revision: current.revision, mensaje: 'La operación ya estaba guardada; no se ha duplicado.' });
    }
    const operation = writeOperation(name, args, current, identity.name || 'Profesional');
    current = checked(await admin.rpc('pdp_connector_commit', { p_hash: tokenHash, p_site_user: userId, p_email: email.toLowerCase(),
      p_expected: args.revision_esperada, p_request: requestId, p_fingerprint: fingerprint, p_next: operation.next,
      p_admission: operation.admission, p_action: operation.action, p_bed: operation.bed, p_case: operation.caseId,
      p_confirmed: args.confirmado, p_anonymized: args.anonimizado, p_notice: PRIVACY_NOTICE_VERSION }));
    return reply({ guardado: true, aplicacion: 'Pase de Planta', url: APP_URL, cama: operation.bed, caso_id: operation.caseId,
      revision: current.revision, ...planningResult(current.cases[operation.bed]), mensaje: name === 'registrar_ingreso' ? 'Ingreso guardado en Pase de Planta.' : 'Evolución añadida en Pase de Planta, conservando las anteriores.' });
  } catch (error) {
    return error instanceof InputError ? reply({ error: error.message }, 400)
      : reply({ error: 'No se pudo confirmar la operación. Consulta el mapa antes de repetir.' }, 503);
  }
}
Deno.serve(handle);
