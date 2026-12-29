import { createClient } from '@supabase/supabase-js';

export const config = await fetch(import.meta.env.BASE_URL + 'config.json', { cache: 'no-store' })
  .then(r => { if (!r.ok) throw new Error('Configuración no disponible'); return r.json(); })
  .catch(() => ({}));
function publicKey(value) {
  if (typeof value !== 'string') return false;
  if (value.startsWith('sb_publishable_')) return value.length > 30;
  try { return JSON.parse(atob(value.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'; } catch { return false; }
}
export const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.supabaseUrl || '') &&
  publicKey(config.publishableKey);
export const client = configured ? createClient(config.supabaseUrl, config.publishableKey, {
  auth: { storageKey: 'pase-de-planta-auth-v1', flowType: 'pkce', persistSession: true, autoRefreshToken: true,
    detectSessionInUrl: true },
}) : null;

export const auth = {
  watchIdentity(id,lock) {
    const listener = client?.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT' || (session?.user?.id && session.user.id!==id)) lock();
    });
    return () => listener?.data.subscription.unsubscribe();
  },
  async getUser() {
    if (!client) return null;
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) return null;
    const { data, error } = await client.auth.getUser();
    if (error) throw new Error('La sesión ha caducado. Identifícate de nuevo.');
    return data.user ? { userId: data.user.id, name: data.user.user_metadata?.full_name || data.user.email,
      email: data.user.email } : null;
  },
  async signIn(email, password) {
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw new Error('No se pudo acceder. Comprueba el correo y la contraseña.');
  },
  async signUp(email, password, name) {
    const { data, error } = await client.auth.signUp({ email, password, options: {
      data: { full_name: name }, emailRedirectTo: new URL(import.meta.env.BASE_URL, location.origin).href,
    } });
    if (error) throw new Error('No se pudo crear la cuenta. Comprueba los datos o inténtalo más tarde.');
    return !!data.session;
  },
  async google() {
    const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: {
      redirectTo: new URL(import.meta.env.BASE_URL, location.origin).href,
    } });
    if (error) throw new Error('No se pudo abrir el acceso con Google.');
  },
  async reset(email) {
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo:
      new URL(import.meta.env.BASE_URL + '?recovery=1', location.origin).href });
    if (error) throw new Error('No se pudo solicitar la recuperación. Inténtalo más tarde.');
  },
  async updatePassword(password) {
    const { error } = await client.auth.updateUser({ password });
    if (error) throw new Error('No se pudo cambiar la contraseña. Solicita un nuevo enlace.');
  },
  async signOut() { if (client) { const { error } = await client.auth.signOut({ scope: 'local' }); if (error) throw error; } },
};

async function request(method, path, body, options = {}) {
  if (!client) throw new Error('El registro compartido todavía no está conectado. Puedes usar la demostración ficticia.');
  const { data: { session } } = await client.auth.getSession();
  if (!session) throw Object.assign(new Error('La sesión ha caducado. Vuelve a identificarte.'), {response:{status:401}});
  const result = await fetch(config.supabaseUrl + '/functions/v1/pase-de-planta', {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: config.publishableKey,
      Authorization: 'Bearer ' + session.access_token },
    body: JSON.stringify({ method, path, query: options.params || {}, body: body || {} }),
    signal: options.signal && typeof AbortSignal.any === 'function' ? AbortSignal.any([options.signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000), cache: 'no-store',
  });
  const data = await result.json().catch(() => null);
  if (!result.ok) {
    const error = new Error(data?.error || 'No se pudo completar la operación.');
    error.response = { status: result.status, data };
    throw error;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.error)
    throw new Error('Respuesta del servidor incompleta. Actualiza el registro para comprobar el resultado.');
  return { data };
}
export const api = {
  get: (path, options) => request('GET', path, null, options),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
};
