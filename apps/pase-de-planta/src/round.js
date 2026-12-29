import { vault, hasRound } from './round-store.js';
import { deadline, validWindow, localChange, localSelection, exchange, snapshot } from './round-sync.js';
import { fieldNames } from './offline-operations.js';
import { clockTime, transferLabel } from './model.js';
import { PRIVACY_NOTICE_VERSION } from './privacy.js';

const $ = (selector) => document.querySelector(selector);
const idle = 5 * 60 * 1000;
const note = 'El equipo verá tus cambios cuando se sincronicen. No introduzcas datos identificativos.';
const btn = (id, label, primary = false) =>
  '<button type="button" id="' +
  id +
  '" class="' +
  (primary ? 'primary ' : '') +
  'wide">' +
  label +
  '</button>';
const password = (id, label) =>
  '<label>' +
  label +
  '<input type="password" id="' +
  id +
  '" required minlength="14" maxlength="160" autocomplete="new-password" spellcheck="false"></label>';
const denied = (err) => [401, 403].includes(err?.response?.status);
const requires = 'Finaliza el pase con conexión para usar esta función.';
const eventLabel = { task: 'Tarea', transfer: 'Traslado', edit: 'Ficha', evolve: 'Evolución', selection: 'Mis pacientes' };
function detail(op, c) {
  const values = (v) => (v === true ? 'Sí' : v === false ? 'No' : String(v ?? 'Sin dato'));
  const message = [eventLabel[op.action] + ' · ' + (op.bed || 'Lista personal') + ' · ' + clockTime(op.at)];
  if (op.text) message.push((op.date ? op.date + ' · ' : '') + op.text);
  if (op.taskAction === 'remove') message.push(op.previous ? 'Quitar tarea completada' : 'Quitar tarea pendiente');
  if (op.action === 'transfer') {
    const label = op.stage === 'destination' ? 'Cambio de destino' : transferLabel(op.stage);
    message.push(label, op.destination || 'Sin destino especificado');
    if (c) message.push('En el registro', transferLabel(c.transfer), c.destination || 'Sin destino especificado');
  }
  if (op.taskAction === 'toggle') message.push(op.done ? 'Marcar completada' : 'Marcar pendiente');
  for (const [k, v] of Object.entries(op.edits || {})) {
    message.push(fieldNames[k] + ' · Tu propuesta\n' + values(v.after));
    if (c) message.push('En el registro\n' + values(c[k]));
  }
  return message.join('\n\n');
}
async function installShell() {
  if (!navigator.serviceWorker || !navigator.locks || !window.indexedDB || !crypto.subtle)
    throw new Error('Necesitas un navegador compatible, almacenamiento local y conexión segura.');
  const scope = import.meta.env.BASE_URL;
  const reg = await navigator.serviceWorker.register(scope + 'round-sw.js', {
    scope,
    updateViaCache: 'none',
  });
  const ready = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => setTimeout(resolve, 20000)),
  ]);
  if (
    !ready ||
    ready.scope !== reg.scope ||
    ready.scope !== new URL(scope, location.origin).href ||
    !ready.active?.scriptURL.endsWith('/round-sw.js') ||
    reg.waiting
  )
    throw new Error('No se pudo preparar la aplicación. Comprueba la red y el espacio disponible.');
  await navigator.storage?.persist?.().catch(() => false);
}
export function createRound({
  api,
  identity,
  validate,
  enter,
  redraw,
  modal,
  close,
  escape,
  dirty,
  hasDrafts,
  notice,
  normal,
  clear,
  identityChanged,
}) {
  let store = null,
    busy = false,
    closed = false,
    release = null,
    problem = '',
    generation = 0,
    stale = true,
    lastUse = 0;
  let listeners, unwatch, tick,
    auto,
    freeze = false,
    nextCheck = 0;
  const data = () => store?.value;
  const active = () => !!data() && !closed;
  const reusable = () => active() && validWindow(data());
  const guard = () => {
    if (!reusable()) throw new Error('Desbloquea el pase antes de continuar.');
  };
  const fetchSnapshot = (session) =>
    api.get('/api/offline', { params: { privacySession: session } }).then((r) => r.data);
  const claims = async (id, session) => {
    const row = await fetchSnapshot(session);
    const fresh = snapshot(row, id, validate),
      started = Date.now(),
      until = deadline(started, row.acceptedAt);
    if (!(until > started)) throw new Error('Renueva la sesión para continuar.');
    return {
      ...fresh,
      started,
      until,
      userId: id,
      name: row.name,
      session,
      blocked: false,
      policy: PRIVACY_NOTICE_VERSION,
    };
  };
  function claim() {
    return new Promise((resolve, reject) => {
      navigator.locks
        .request('pdp-round-owner', { ifAvailable: true }, (lock) => {
          if (!lock) {
            reject(new Error('Ya hay un pase abierto en otra pestaña. Bloquéalo primero.'));
            return;
          }
          return new Promise((done) => {
            release = done;
            resolve();
          });
        })
        .catch(reject);
    });
  }
  const orphanDrafts = () =>
    Object.entries(data().drafts).filter(
      ([id]) => !Object.values(data().census.cases).some((c) => c.id === id),
    );
  const pending = () => data().queue.length + data().review.length + Object.keys(data().drafts).length;
  function paint() {
    if (!active()) return;
    const d = data(),
      line = $('#round-state');
    const review = d.review.length + orphanDrafts().length;
    const parts = [
      busy
        ? 'Sincronizando…'
        : !navigator.onLine
          ? 'Sin conexión'
          : stale
            ? 'Sin verificar'
            : d.queue.length
              ? 'Guardado local'
              : review
                ? 'Revisión pendiente'
                : 'Sincronizado',
      'Mapa de las ' + clockTime(d.lastSync),
    ];
    if (d.queue.length)
      parts.push(d.queue.length === 1 ? '1 cambio pendiente' : d.queue.length + ' cambios pendientes');
    if (review) parts.push(review === 1 ? '1 cambio por revisar' : review + ' cambios por revisar');
    if (problem) parts.push(problem);
    const inside = $('#modal .round-modal-status');
    if (inside) {
      inside.textContent = parts.join(' · ');
      inside.classList.toggle(
        'round-warn',
        !!(problem || stale || d.queue.length || review || !navigator.onLine),
      );
    }
    if (line) {
      line.textContent = parts.join(' · ');
      line.toggleAttribute(
        'data-warning',
        !!(problem || stale || d.queue.length || review || !navigator.onLine),
      );
      $('#round-review').hidden = !review;
      $('#round-end').disabled = busy;
      $('#refresh').disabled = busy;
    }
  }
  async function lock(block = false) {
    if (closed) return;
    closed = true;
    generation++;
    clearInterval(tick);
    clearTimeout(auto);
    document.documentElement.classList.add('round-locked');
    document.querySelectorAll('dialog[open]').forEach((x) => x.close());
    document.getElementById('app').replaceChildren();
    if (block) {
      try {
        localStorage.setItem('pdp-needs-login', '1');
      } catch {}
      await store
        .update((d) => {
          d.blocked = true;
        })
        .catch(() => {});
    }
    await store.settled();
    store.lock();
    release?.();
    location.replace(import.meta.env.BASE_URL);
  }
  function checkTime() {
    if (!active()) return false;
    if (!reusable() || Date.now() - lastUse >= idle) {
      void lock(!reusable());
      return false;
    }
    return true;
  }
  function schedule(ms = 400) {
    clearTimeout(auto);
    if (active() && navigator.onLine) auto = setTimeout(() => sync(), ms);
  }
  async function sync() {
    if (!checkTime() || busy || dirty() || document.hidden) return;
    if (!navigator.onLine) {
      stale = true;
      paint();
      return;
    }
    busy = true;
    problem = '';
    paint();
    nextCheck = Date.now() + 30000;
    const seq = generation;
    const alive = () => reusable() && seq === generation;
    try {
      await store.settled();
      if (!alive()) return;
      const d = data();
      const result = await exchange(d, {
        validate,
        alive,
        fetchSnapshot: () => fetchSnapshot(d.session),
        send: (operation) =>
          api
            .post('/api/offline', { operation, privacySession: d.session, userId: d.userId })
            .then((r) => r.data),
      });
      if (!result || !alive() || dirty()) return;
      // Do not change the patient behind an open editor or during a local write.
      freeze = true;
      document.querySelector('.map-page')?.setAttribute('inert', '');
      await store.update((state) => {
        Object.assign(state, result);
      });
      if (!active()) return;
      stale = false;
      redraw(data());
      if (d.queue.length && !result.review.length) notice('Todos los cambios se han sincronizado.');
    } catch (err) {
      if (!active()) return;
      if (denied(err)) {
        await lock(true);
        return;
      }
      stale = true;
      problem =
        err.response?.status === 409
          ? 'El registro cambió. Se reintentará.'
          : 'Sin confirmar. Se volverá a intentar.';
    } finally {
      document.querySelector('.map-page')?.removeAttribute('inert');
      freeze = false;
      busy = false;
      paint();
      if (active() && data().queue.length) schedule(6000);
    }
  }
  function activate(v, online) {
    store = v;
    closed = false;
    problem = '';
    nextCheck = 0;
    listeners = new AbortController();
    const { signal } = listeners;
    lastUse = Date.now();
    stale = !online;
    for (const ev of ['pointerdown', 'keydown', 'input', 'touchstart', 'wheel'])
      window.addEventListener(
        ev,
        () => {
          if (checkTime()) lastUse = Date.now();
        },
        { capture: true, passive: true, signal },
      );
    window.addEventListener('offline', () => {
      stale = true;
      paint();
    }, { signal });
    window.addEventListener('online', () => schedule(30), { signal });
    window.addEventListener('focus', () => {
      if (checkTime()) schedule(100);
    }, { signal });
    window.addEventListener('pagehide', () => {
      document.documentElement.classList.add('round-locked');
      store.lock();
      closed = true;
      release?.();
    }, { signal });
    window.addEventListener('pageshow', (ev) => {
      if (ev.persisted) location.reload();
    }, { signal });
    document.addEventListener('visibilitychange', () => {
      document.documentElement.classList.toggle('round-locked', document.hidden || closed);
      if (!document.hidden && checkTime()) schedule(100);
    }, { signal });
    unwatch = identityChanged(data().userId, () => {
      if (active()) void lock(true);
    });
    window.addEventListener('storage', (event) => {
      if (active() && event.key === 'pase-de-planta-auth-v1') {
        try {
          if (JSON.parse(event.newValue)?.user?.id === data().userId) return;
        } catch {}
        void lock(true);
      }
    }, { signal });
    tick = setInterval(() => {
      if (checkTime() && !document.hidden && Date.now() >= nextCheck && navigator.onLine) schedule(0);
    }, 2000);
    enter(data());
    schedule(150);
  }
  async function open(phrase, create, logged) {
    await claim();
    let v;
    try {
      const current = logged ? identity() : null;
      if (logged && !current.id) throw new Error('Vuelve a iniciar sesión.');
      if (create) {
        const snap = await claims(current.id, current.session);
        await installShell();
        if (identity().id !== current.id || identity().session !== current.session)
          throw new Error('La sesión ha cambiado.');
        v = await vault(phrase, { ...snap, queue: [], review: [], drafts: {} });
        localStorage.removeItem('pdp-needs-login');
        activate(v, true);
        return;
      }
      v = await vault(phrase);
      const d = v.value;
      if (logged) {
        if (d.userId !== current.id) throw new Error('Accede con la misma cuenta que inició el pase.');
        const renew = await claims(current.id, current.session);
        if (identity().id !== current.id || identity().session !== current.session)
          throw new Error('La sesión ha cambiado.');
        await v.update((state) => {
          if (!state.queue.length) Object.assign(state, renew);
          else
            for (const k of ['started', 'until', 'blocked', 'session', 'policy', 'name']) state[k] = renew[k];
        });
        localStorage.removeItem('pdp-needs-login');
      } else {
        if (!validWindow(d) || localStorage.getItem('pdp-needs-login') || d.policy !== PRIVACY_NOTICE_VERSION)
          throw new Error('Identifícate en línea con la cuenta del pase para renovar el acceso.');
        const cached = JSON.parse(localStorage.getItem('pase-de-planta-auth-v1') || 'null');
        if (cached?.user?.id !== d.userId)
          throw new Error('Vuelve a identificarte en línea con la cuenta del pase.');
        if (navigator.onLine) {
          try {
            snapshot(await fetchSnapshot(d.session), d.userId, validate);
          } catch (err) {
            if (denied(err)) {
              await v.update((state) => {
                state.blocked = true;
              });
              throw new Error('Acceso caducado o retirado. Vuelve a identificarte en línea.');
            }
            if (err.response) throw err;
          }
        }
      }
      validate(v.value.census, v.value.caseIds);
      activate(v, false);
    } catch (err) {
      v?.lock();
      release?.();
      throw err;
    }
  }
  function bindUnlock(create, logged) {
    const form = $('#round-form');
    form.onsubmit = async (event) => {
      event.preventDefault();
      const pass = $('#round-phrase').value,
        submit = $('#round-unlock'),
        error = $('#round-error');
      if (submit.disabled) return;
      if (create && (pass.trim().length < 14 || pass !== $('#round-again').value)) {
        error.textContent = 'Las frases deben coincidir y contener al menos 14 caracteres.';
        return;
      }
      submit.disabled = true;
      error.textContent = create ? 'Preparando la copia protegida…' : 'Comprobando el pase…';
      try {
        await open(pass, create, logged);
      } catch (err) {
        error.textContent = err.message;
        submit.disabled = false;
      }
    };
  }
  function form(create) {
    return (
      '<form id="round-form">' +
      password('round-phrase', 'Frase de acceso al pase') +
      (create ? password('round-again', 'Repite la frase') : '') +
      '<p id="round-error" role="alert"></p><button class="primary wide" id="round-unlock">' +
      (create ? 'Preparar el pase' : 'Desbloquear') +
      '</button></form>'
    );
  }
  async function gate() {
    const params = new URLSearchParams(location.search);
    if (
      !window.indexedDB ||
      params.has('recovery') ||
      params.has('code') ||
      location.hash.includes('access_token=')
    )
      return false;
    try {
      if (!(await hasRound())) return false;
    } catch {
      return false;
    }
    $('#app').innerHTML =
      '<main class="welcome"><section id="round-locked" class="login"><h1>Pase bloqueado</h1>' +
      '<p>Desbloquea la copia de este dispositivo con la frase del pase.</p>' +
      form(false) +
      '<p class="round-hint">Si ha caducado, entra con conexión y pulsa «Retomar pase» con tu cuenta. Los cambios pendientes se conservan.</p>' +
      btn('round-live', 'Identificarme en línea') +
      '</section></main>';
    bindUnlock(false, false);
    $('#round-live').onclick = () => {
      if (!$('#round-unlock').disabled) normal();
    };
    return true;
  }
  async function start() {
    if (dirty()) return;
    if (hasDrafts()) {
      notice('Guarda o descarta los borradores del registro antes de abrir un pase.');
      return;
    }
    const existing = await hasRound();
    if (dirty() || !identity().id) return;
    modal(
      existing ? 'Retomar pase' : 'Preparar pase sin conexión',
      '<p class="round-warn">' +
        note +
        '</p>' +
        (existing
          ? '<p>Usa la frase con la que protegiste el pase de este dispositivo.</p>'
          : '<p>Guarda el mapa de ingresos activos en este dispositivo personal autorizado. La copia estará cifrada. El pase dura hasta 8 horas y se bloquea tras 5 minutos sin actividad.</p>' +
            '<p>Elige una frase exclusiva de al menos 14 caracteres. No uses la contraseña de tu cuenta. Si olvidas la frase, no podrás recuperar los cambios locales.</p>' +
            '<p class="round-hint">Sincroniza y finaliza el pase antes de borrar datos del navegador o cambiar de dispositivo.</p>') +
        form(!existing),
    );
    bindUnlock(!existing, true);
    $('#modal').addEventListener(
      'cancel',
      (e) => {
        if ($('#round-unlock')?.disabled) e.preventDefault();
      },
      { once: true },
    );
  }
  function review() {
    const items = [
      ...data().review,
      ...orphanDrafts().map(([id, f]) => ({
        op: { caseId: id, action: 'evolve', text: f.text, date: f.date, at: f.savedAt },
        reason: 'Borrador de un ingreso que ya no está activo.',
      })),
    ];
    modal(
      'Revisar cambios',
      '<div class="round-reviews"><p class="round-warn">Estos cambios no se han aplicado. Comprueba el ingreso antes de trasladar cualquier texto al registro.</p>' +
        items
          .map(({ op, reason }, i) => {
            const c = Object.values(data().census.cases).find((c) => c.id === op.caseId);
            return (
              '<article><strong>' +
              escape(reason) +
              '</strong><pre>' +
              escape(detail(op, c)) +
              '</pre>' +
              (c ? '<p>Cama actual · ' + escape(c.bed) + '</p>' : '') +
              '<button data-review-copy="' +
              i +
              '">Copiar texto</button> <button data-review-done="' +
              i +
              '">Resolver…</button></article>'
            );
          })
          .join('') +
        '</div>',
    );
    document.querySelectorAll('[data-review-copy]').forEach(
      (b) =>
        (b.onclick = async () => {
          const op = items[b.dataset.reviewCopy].op;
          try {
            await navigator.clipboard.writeText(op.taskAction === 'remove' ? detail(op) : op.text || detail(op));
            b.textContent = 'Copiado';
          } catch {
            b.textContent = 'Selecciona el texto para copiarlo';
          }
        }),
    );
    document.querySelectorAll('[data-review-done]').forEach(
      (b) =>
        (b.onclick = () => {
          const { op } = items[b.dataset.reviewDone];
          modal(
            'Resolver cambio',
            '<p>Confirma que ya revisaste el cambio y no necesitas conservar esta copia local. No se enviará al registro.</p>',
            '<button id="review-back">Volver</button><button id="review-confirm" class="danger">Descartar copia</button>',
          );
          $('#review-back').onclick = review;
          $('#review-confirm').onclick = async () => {
            try {
              guard();
              generation++;
              await store.update((d) => {
                if (op.id) d.review = d.review.filter((r) => r.op.id !== op.id);
                else delete d.drafts[op.caseId];
              });
              close();
              redraw(data());
              schedule();
            } catch (err) {
              notice(err.message);
            }
          };
        }),
    );
  }
  async function end(logout = false) {
    if (!active() || busy) return;
    await store.settled();
    if (!active()) return;
    if (pending()) {
      const drafts = Object.values(data().census.cases)
        .filter((c) => data().drafts[c.id])
        .map((c) => c.bed);
      modal(
        'Pase pendiente',
        '<p>Sincroniza o revisa los cambios antes de finalizar. Puedes bloquear el pase sin perder lo guardado.</p>' +
          (drafts.length
            ? '<p>Abre «Evolución» para guardar o descartar los borradores de estas camas: ' +
              escape(drafts.join(', ')) +
              '.</p>'
            : ''),
        '<button id="round-stay">Volver</button><button id="round-pause">Bloquear pase</button>',
      );
      $('#round-stay').onclick = close;
      $('#round-pause').onclick = () => lock();
      return;
    }
    modal(
      logout ? 'Finalizar pase y cerrar sesión' : 'Finalizar pase',
      '<p>Se eliminará la copia cifrada de este dispositivo y ' +
        (logout ? 'se cerrará la sesión.' : 'volverás al mapa en línea sin cerrar la sesión.') +
        ' Necesitas conexión.</p>',
      '<button id="round-stay">Volver</button><button id="round-confirm" class="primary">' +
        (logout ? 'Finalizar y cerrar sesión' : 'Finalizar y volver al mapa') + '</button>',
    );
    $('#round-stay').onclick = close;
    $('#round-confirm').onclick = async () => {
      const button = $('#round-confirm');
      const content = $('#modal-content');
      button.disabled = true;
      content.inert = true;
      try {
        guard();
        freeze = true;
        const d = data();
        // Revalidate membership and the original privacy session before deleting the vault.
        const me = logout ? null : (await api.get('/api/me')).data;
        if (!logout && (me?.userId !== d.userId || !['owner', 'admin', 'staff'].includes(me.role)))
          throw Object.assign(new Error('Acceso no disponible.'), { response: { status: 403 } });
        const row = await fetchSnapshot(d.session);
        snapshot(row, d.userId, validate);
        if (!checkTime() || !button.isConnected || !$('#modal')?.open || pending()) return;
        await store.update(() => null);
        if (closed) return;
        clearInterval(tick);
        clearTimeout(auto);
        listeners.abort();
        unwatch?.();
        release?.();
        edits.clear();
        document.documentElement.classList.remove('round-locked');
        await clear(logout, d.session, me, row);
      } catch (err) {
        if (!active()) {
          if (!closed) location.reload();
          return;
        }
        if (denied(err)) {
          await lock(true);
          return;
        }
        notice('No se pudo finalizar. Comprueba la conexión. La copia sigue guardada.');
      } finally {
        freeze = false;
        content.inert = false;
        button.disabled = false;
      }
    };
  }
  function bind() {
    const line = document.createElement('div');
    line.className = 'round-line';
    $('.controls').prepend(line);
    if (!active()) {
      line.innerHTML = '<button id="round-start">Pase sin conexión</button>';
      const button = $('#round-start');
      hasRound()
        .then((yes) => {
          if (yes) button.textContent = 'Retomar pase';
        })
        .catch(() => {
          button.hidden = true;
        });
      button.onclick = () => start().catch((e) => notice(e.message));
      return;
    }
    line.innerHTML =
      '<strong id="round-state" role="status"></strong><button id="round-review">Revisar</button>' +
      '<button id="round-lock">Bloquear</button><button id="round-end">Finalizar pase</button>';
    $('#round-review').onclick = review;
    $('#round-lock').onclick = () => lock();
    $('#round-end').onclick = () => end();
    $('#status').textContent = 'Pase protegido hasta las ' + clockTime(data().until);
    $('#status').classList.remove('synced');
    $('#refresh').onclick = () => sync();
    paint();
  }
  function restrict() {
    if (!active()) return;
    for (const node of document.querySelectorAll(
      '#stats,#openDemo,#archive,#team,#resetRegistry,#activity24,#addBed,#move,[data-discharge],[data-remove],.emptybed [data-open]',
    )) {
      node.disabled = true;
      node.title = requires;
      node.setAttribute('aria-description', requires);
    }
    for (const node of document.querySelectorAll('.emptybed .addpatient')) node.textContent = 'Solo en línea';
    for (const node of document.querySelectorAll('#map [data-open]')) {
      const id = data().census.cases[node.dataset.open]?.id;
      if (!id) continue;
      node.querySelector('.round-pending')?.remove();
      const label = data().review.some((r) => r.op.caseId === id)
        ? 'Revisar'
        : data().queue.some((op) => op.caseId === id)
          ? 'Pendiente de envío'
          : data().drafts[id]
            ? 'Borrador'
            : '';
      if (label)
        node.insertAdjacentHTML(
          'beforeend',
          '<span class="round-pending"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 18H5a4 4 0 0 1-1-8 7 7 0 0 1 14-1 5 5 0 0 1 0 10h-1M12 22V11m-4 4 4-4 4 4"/></svg>' +
            label +
            '</span>',
        );
    }
    paint();
  }
  async function save(change) {
    guard();
    if (freeze) throw new Error('Actualizando el mapa. Vuelve a guardar.');
    generation++;
    await store.update((d) => change(d));
    guard();
    paint();
    schedule();
    return data();
  }
  const edits = new Map();
  const drafts = {
    get: (_, id) => (edits.has(id) ? edits.get(id).value : data()?.drafts[id]),
    has: () => active() && !!Object.keys(data().drafts).length,
    clear: () => {},
    prune: () => {},
    set: (_, id, f) => writeDraft(id, f),
    remove: (_, id) => writeDraft(id, null),
  };
  function writeDraft(id, value) {
    if (!active()) return;

    const item = { value };
    edits.set(id, item);
    if (!value) restrict();
    store
      .update((d) => {
        // Older pending keystrokes need not overwrite more recent ones.
        if (edits.get(id) !== item) return false;
        if (!value) delete d.drafts[id];
        else d.drafts[id] = { ...value, savedAt: Date.now() };
      })
      .then(() => {
        if (edits.get(id) === item) {
          edits.delete(id);
          if (!$('#eform')) restrict();
        }
      })
      .catch(() => {
        problem = 'No se ha podido guardar el borrador.';
        paint();
        notice(problem);
      });
  }
  return {
    gate,
    bind,
    restrict,
    active,
    paint,
    sync,
    schedule,
    lock,
    end,
    drafts,
    leaving: () => closed,
    busy: () => freeze,
    blocked: requires,
    save: (mutation) => save((d) => localChange(d, mutation)),
    select: (ids) => save((d) => localSelection(d, ids)),
  };
}
