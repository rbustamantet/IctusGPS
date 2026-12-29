import { applyOperation } from './offline-operations.js';
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import { base, change, restoreCase, date, sevenDays } from './model.js';
import { statsArchiveRow } from './statistics.js';
import { PRIVACY_NOTICE_VERSION, validPrivacySession } from './privacy.js';

const ORIGINS = new Set(['https://www.ictusgps.com', 'https://ictusgps.com', 'http://localhost:5173', 'http://localhost:4173']);
const APP_URL = 'https://www.ictusgps.com/www/pase-de-planta/';
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } });
const uuid = (x: unknown) => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);
class Failure extends Error { constructor(public status: number, message: string, public code = '') { super(message); } }
function checked(result: any) {
  if (result.error) {
    const code = result.error.code;
    if (code === '40001') throw new Failure(409, 'El registro ha cambiado. Actualiza y revisa antes de guardar.');
    if (code === '42501') throw new Failure(403, 'Acceso no autorizado o aceptación caducada. Vuelve a entrar.');
    throw new Failure(503, 'No se pudo confirmar la operación. Actualiza el registro antes de repetir.');
  }
  return result.data;
}
const state = async () => checked(await admin.from('pdp_census').select('state').eq('id', true).single()).state;
async function acceptance(userId: string, session: unknown) {
  if (!validPrivacySession(session)) return null;
  return checked(await admin.from('pdp_privacy').select('accepted_at,version').eq('user_id', userId)
    .eq('session_id', session).eq('version', PRIVACY_NOTICE_VERSION).is('ended_at', null)
    .gt('accepted_at', new Date(Date.now() - 86400000).toISOString()).maybeSingle());
}
async function fingerprint(body: unknown) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(body)));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
}
export async function handle(request: Request) {
  const origin = request.headers.get('Origin');
  const headers: Record<string, string> = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  if (origin && ORIGINS.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
  const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers });
  if (origin && !ORIGINS.has(origin)) return response({ error: 'Origen no autorizado.' }, 403);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return response({ error: 'Método no permitido.' }, 405);
  try {
    const authorization = request.headers.get('Authorization') || '';
    if (!authorization.startsWith('Bearer ')) throw new Failure(401, 'Identifícate para acceder.');
    const { data: userData, error: authError } = await admin.auth.getUser(authorization.slice(7));
    const user = userData.user;
    if (authError || !user || !user.email_confirmed_at || !user.email) throw new Failure(401, 'Sesión no válida. Confirma tu correo y vuelve a entrar.');
    const email = user.email.toLowerCase();
    const member = checked(await admin.from('pdp_members').select('email,name,role,active').eq('email', email).maybeSingle());
    const bytes = await request.text();
    if (new TextEncoder().encode(bytes).length > 100000) throw new Failure(413, 'Solicitud demasiado extensa.');
    let envelope;
    try { envelope = JSON.parse(bytes); } catch { throw new Failure(400, 'Solicitud no válida.'); }
    const { method, path, body: rawBody = {}, query: rawQuery = {} } = envelope;
    const body = rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody) ? rawBody : {};
    const query = rawQuery && typeof rawQuery === 'object' && !Array.isArray(rawQuery) ? rawQuery : {};
    const route = method + ' ' + path;
    const name = member?.name || String(user.user_metadata?.full_name || email).slice(0, 120);
    if (route === 'GET /api/me') {
      const noteCustodian = member?.active && member.role === 'owner' &&
        checked(await admin.rpc('pdp_note_bin', {p_actor:user.id, p_op:'access'})) === true;
      return response({ userId: user.id, name, role: member?.active ? member.role : null, noteCustodian });
    }
    if (!member?.active) throw new Failure(403, 'Tu correo todavía no está autorizado. Contacta con la persona responsable.');
    const session = query.privacySession || body.privacySession;
    if (route === 'GET /api/privacy/status') return response({ accepted: !!await acceptance(user.id, session), version: PRIVACY_NOTICE_VERSION });
    if (route === 'POST /api/privacy/accept') {
      if (!validPrivacySession(session) || body.accepted !== true || body.version !== PRIVACY_NOTICE_VERSION)
        throw new Failure(400, 'Es necesario aceptar el aviso de confidencialidad vigente.');
      checked(await admin.from('pdp_privacy').upsert({ user_id: user.id, session_id: session,
        version: PRIVACY_NOTICE_VERSION, accepted_at: new Date().toISOString(), ended_at: null }, { onConflict: 'user_id,session_id' }));
      return response({ accepted: true, version: PRIVACY_NOTICE_VERSION });
    }
    if (route === 'POST /api/privacy/end') {
      if (validPrivacySession(session)) checked(await admin.from('pdp_privacy').update({ ended_at: new Date().toISOString() })
        .eq('user_id', user.id).eq('session_id', session));
      return response({ ok: true });
    }
    if (!await acceptance(user.id, session)) throw new Failure(403, 'Acepta el aviso de confidencialidad al entrar.', 'privacy_required');
    if (route === 'GET /api/evolution-trash' || route === 'POST /api/evolution-trash') {
      if (member.role !== 'owner') throw new Failure(403,'Solo el propietario designado puede gestionar evoluciones.');
      const actor = {p_actor:user.id, p_session:session};
      if (method === 'GET') {
        const offset = Number(query.offset ?? 0);
        if (!Number.isSafeInteger(offset) || offset < 0 || offset > 2147483647)
          throw new Failure(400,'Página no válida.');
        return response(checked(await admin.rpc('pdp_note_bin',{...actor,p_op:'list',p_offset:offset})));
      }
      if (!['trashEvolution','restoreEvolution'].includes(body.action) || body.confirmed !== true ||
          !Number.isSafeInteger(body.revision) || body.revision < 0 || !uuid(body.caseId) ||
          !uuid(body.noteId) || !uuid(body.requestId)) throw new Failure(400,'Confirma una evolución válida.');
      return response(checked(await admin.rpc('pdp_note_bin',{...actor,p_op:body.action,p_expected:body.revision,
        p_request:body.requestId,p_fingerprint:await fingerprint(body),p_episode:body.caseId,p_note:body.noteId})));
    }
    if (route === 'GET /api/offline' || route === 'POST /api/offline') {
      // Explicit override wins. Only the approved production project defaults to enabled.
      const configured = Deno.env.get('PDP_OFFLINE_ENABLED');
      const enabled = configured == null
        ? Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '') === 'https://aelzxsdmzkylebvowilp.supabase.co'
        : configured === 'true';
      if (!enabled)
        throw new Failure(403,'El pase sin conexión no está habilitado en este entorno.');
      if (method === 'GET') {
        const accepted = await acceptance(user.id,session);
        if (!accepted) throw new Failure(403,'Renueva la sesión.');
        const snapshot = checked(await admin.rpc('pdp_my_census',{p_actor:user.id}));
        return response({...snapshot, userId:user.id, name, acceptedAt:accepted.accepted_at});
      }
      const op = body.operation;
      if (body.userId !== user.id || !uuid(op?.id)) throw new Failure(403,'Comprueba la cuenta del pase.');
      // The privacy session can be renewed without changing the identity of a queued operation.
      const hash = await fingerprint({offline:1,operation:op});
      const receipt = checked(await admin.from('pdp_receipts').select('user_id,fingerprint').eq('id',op.id).maybeSingle());
      if (receipt) {
        if (receipt.user_id !== user.id || receipt.fingerprint !== hash)
          throw new Failure(409,'La operación no coincide con la original.','review');
        return response({confirmed:op.id});
      }
      if (op.action==='selection') {
        if (![op.add,op.remove].every(ids=>Array.isArray(ids) && ids.length<=150 && ids.every(uuid)))
          throw new Failure(400,'Selección no válida.','review');
        checked(await admin.rpc('pdp_offline_selection',{p_actor:user.id,p_session:session,
          p_request:op.id,p_fingerprint:hash,p_add:op.add,p_remove:op.remove}));
      } else {
        const current=await state();
        let result;
        try { result=applyOperation(current,op,name); }
        catch (error) { throw new Failure(409,(error as Error).message,'review'); }
        checked(await admin.rpc('pdp_commit',{p_actor:user.id,p_session:session,
          p_expected:current.revision,p_request:op.id,p_fingerprint:hash,p_next:result.next,
          p_archive:null,p_admission:null,p_action:op.action,p_bed:result.bed,p_case:op.caseId}));
      }
      return response({confirmed:op.id});
    }
    if (route === 'GET /api/census') return response(await state());
    if (route === 'GET /api/my-census')
      return response(checked(await admin.rpc('pdp_my_census', { p_actor: user.id })));
    if (route === 'GET /api/preferences') {
      // Older open clients still expect bed labels. Never accept them for new writes.
      const ids = checked(await admin.from('pdp_preferences').select('selected').eq('user_id', user.id).maybeSingle())?.selected || [];
      const cases = (await state()).cases;
      return response({ selected: Object.keys(cases).filter(bed => ids.includes(cases[bed].id) || ids.includes(bed)) });
    }
    if (route === 'PUT /api/preferences') {
      if (!Array.isArray(body.caseIds))
        throw new Failure(409, 'Recarga Pase de Planta para seleccionar pacientes por ingreso.');
      if (body.caseIds.length > 150 || !body.caseIds.every(uuid))
        throw new Failure(400, 'Selección de pacientes no válida.');
      checked(await admin.rpc('pdp_save_selection', { p_actor: user.id, p_ids: [...new Set(body.caseIds)] }));
      return response({ ok: true });
    }
    if (route === 'GET /api/archive' || route === 'GET /api/statistics/archive') {
      const stats = route.includes('/statistics/'), before = await state();
      if (stats && String(before.revision) !== String(query.revision)) throw new Failure(409, 'El registro cambió. Actualiza las estadísticas.');
      const offset = query.cursor ? Number(query.cursor) : 0, limit = stats ? 20 : 30;
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) throw new Failure(400, 'Página no válida.');
      const rows = checked(await admin.from('pdp_archive').select('record').order('id').range(offset, offset + limit));
      const after = await state();
      if (after.revision !== before.revision) throw new Failure(409, 'El registro cambió. Actualiza y repite la consulta.');
      return response({ items: rows.slice(0, limit).map((r: any) => stats ? statsArchiveRow(r.record) : r.record),
        nextToken: rows.length > limit ? String(offset + limit) : null });
    }
    if (route === 'GET /api/stats') {
      const days = sevenDays(date());
      const rows = checked(await admin.from('pdp_daily').select('day,total').in('day', days));
      return response(days.map((day: string) => ({ day, total: rows.find((r: any) => r.day === day)?.total || 0 })));
    }
    if (route === 'GET /api/team' || route === 'POST /api/team/invite' || route === 'POST /api/team/remove') {
      if (!['owner', 'admin'].includes(member.role)) throw new Failure(403, 'Solo la administración puede gestionar el equipo.');
      if (route === 'GET /api/team') return response({ members: checked(await admin.from('pdp_members').select('email,name,role').eq('active', true).order('created_at'))
        .map((m: any) => ({ ...m, userId: m.email })) });
      const target = String(body.email || body.userId || '').trim().toLowerCase();
      checked(await admin.rpc('pdp_manage_member', { p_actor: user.id, p_email: target, p_remove: route.endsWith('/remove') }));
      return response({ ok: true, authorized: true, emailed: false, joinUrl: APP_URL });
    }
    if (route === 'POST /api/change' || route === 'POST /api/restore' || route === 'POST /api/reset/begin') {
      if (!Number.isSafeInteger(body.revision) || body.revision < 0 || !uuid(body.requestId)) throw new Failure(400, 'Solicitud de cambio no válida.');
      const hash = await fingerprint(body);
      const receipt = checked(await admin.from('pdp_receipts').select('user_id,fingerprint').eq('id', body.requestId).maybeSingle());
      if (receipt) {
        if (receipt.user_id !== user.id || receipt.fingerprint !== hash) throw new Failure(409, 'Operación duplicada no válida.');
        return response(await state());
      }
      const current = await state();
      if (current.revision !== body.revision) throw new Failure(409, 'Otro profesional ha actualizado el mapa. Actualiza y revisa antes de guardar.');
      let next, archived = null, admission = null, action = body.action, restoredOriginal = null;
      if (route.endsWith('/reset/begin')) {
        if (member.role !== 'owner') throw new Failure(403, 'Solo el propietario puede limpiar el registro.');
        if (body.confirmation !== 'BORRAR' || !['admissions', 'map'].includes(body.mode)) throw new Failure(400, 'Confirmación no válida.');
        next = { ...base(), extra: body.mode === 'admissions' ? current.extra : [], revision: current.revision + 1,
          updatedAt: new Date().toISOString(), resetJob: null };
        action = body.mode === 'map' ? 'resetMap' : 'resetAdmissions';
      } else if (route === 'POST /api/restore') {
        if (!uuid(body.archiveId)) throw new Failure(400,'Alta archivada no válida.');
        const row=checked(await admin.from('pdp_archive').select('record').eq('id',body.archiveId).maybeSingle());
        if (!row) throw new Failure(409,'El alta ya fue recuperada o el archivo ha cambiado. Actualiza y revisa.');
        restoredOriginal=row.record;
        try { next=restoreCase(current,row.record,body.bed,name).next; }
        catch(error) { throw new Failure(400,(error as Error).message); }
        action='restore';
      } else {
        try { const result = change(current, body, name); next = result.next; archived = result.archive; admission = result.admission; }
        catch (error) { throw new Failure(400, (error as Error).message); }
      }
      if (restoredOriginal) return response(checked(await admin.rpc('pdp_restore', {
        p_actor:user.id,p_session:session,p_expected:current.revision,p_request:body.requestId,
        p_fingerprint:hash,p_next:next,p_archive_id:body.archiveId,p_original:restoredOriginal,p_bed:body.bed
      })));
      const updated = checked(await admin.rpc('pdp_commit', { p_actor: user.id, p_session: session,
        p_expected: current.revision, p_request: body.requestId, p_fingerprint: hash, p_next: next,
        p_archive: archived, p_admission: admission, p_action: action,
        p_bed: body.bed || null, p_case: body.caseId || next.cases[body.bed]?.id || null }));
      return response(updated);
    }
    if (route === 'POST /api/reset/step') {
      if (member.role !== 'owner') throw new Failure(403, 'Solo el propietario puede limpiar el registro.');
      return response(await state());
    }
    throw new Failure(404, 'Operación no disponible.');
  } catch (error) {
    return error instanceof Failure ? response({ error: error.message, code: error.code }, error.status)
      : response({ error: 'No se pudo completar la operación. Actualiza antes de volver a guardar.' }, 503);
  }
}
Deno.serve(handle);
