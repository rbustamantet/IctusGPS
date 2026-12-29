// One encrypted record per installation. A single IDB transaction commits both projection and outbox.
const enc = new TextEncoder();
const context = enc.encode('pase-de-planta/round/v1');
const random = (length) => crypto.getRandomValues(new Uint8Array(length));
// A new vault also needs a random, non-exportable key held by this browser.
// Existing vaults keep the original derivation until the round is finished.
export const newLocalKey = () => crypto.subtle.generateKey(
  { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign'],
);
export async function derive(passphrase, salt, localKey) {
  const input = enc.encode(passphrase);
  const material = localKey ? await crypto.subtle.sign('HMAC', localKey, input) : input;
  const key = await crypto.subtle.importKey('raw', material, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    key,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
export async function seal(data, key, salt) {
  const iv = random(12);
  const bytes = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: context },
    key,
    enc.encode(JSON.stringify(data)),
  );
  return { iv, bytes, salt, version: crypto.randomUUID() };
}
export async function unseal(row, key) {
  const raw = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: row.iv, additionalData: context },
    key,
    row.bytes,
  );
  return JSON.parse(new TextDecoder().decode(raw));
}
const failStorage =
  'No se pudo guardar en el dispositivo. Comprueba el espacio disponible. El cambio no se ha confirmado.';
function access(write = false, expected = null, replacement = null) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('pdp-round-v1', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('vault');
    req.onerror = req.onblocked = () => reject(new Error(failStorage));
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction('vault', write ? 'readwrite' : 'readonly', { durability: 'strict' });
        let error = failStorage;
        tx.onabort = () => reject(new Error(error));
        const store = tx.objectStore('vault'),
          get = store.get('active');
        get.onsuccess = () => {
          if (!write) return;
          if ((get.result?.version ?? null) !== expected) {
            error = 'El pase ha cambiado en otra pestaña. Vuelve a abrir la aplicación.';
            tx.abort();
            return;
          }
          if (replacement) store.put(replacement, 'active');
          else store.delete('active');
        };
        tx.oncomplete = () => resolve(get.result);
      } catch {
        reject(new Error(failStorage));
      } finally {
        db.close();
      }
    };
  });
}
export async function hasRound() {
  return !!(await access());
}
export async function vault(passphrase, initial) {
  const row = await access();
  if (initial && row) throw new Error('Ya hay un pase en este dispositivo. Desbloquéalo antes de continuar.');
  if (!initial && !row) throw new Error('No hay un pase guardado.');
  const salt = row?.salt || random(16);
  const localKey = row ? row.localKey : await newLocalKey();
  let key = await derive(passphrase, salt, localKey);
  let value = initial,
    version = row?.version ?? null;
  if (row) {
    try {
      value = await unseal(row, key);
    } catch {
      throw new Error('No se pudo abrir el pase. Comprueba la clave del pase.');
    }
  }
  let chain = Promise.resolve();
  function update(fn) {
    const next = chain.then(async () => {
      if (!key) throw new Error('Pase bloqueado.');
      const draft = structuredClone(value);
      const result = fn(draft);
      if (result === false) return;
      const remove = result === null;
      const record = remove ? null : await seal(draft, key, salt);
      if (!key) throw new Error('Pase bloqueado.');
      if (record && localKey) record.localKey = localKey;
      await access(true, version, record);
      version = record?.version ?? null;
      if (key) value = remove ? null : draft;
      if (remove) key = null;
    });
    chain = next.catch(() => {});
    return next;
  }
  if (initial) await update(() => {});
  return {
    get value() {
      return value;
    },
    update,
    lock() {
      key = null;
      value = null;
    },
    settled: () => chain,
  };
}
