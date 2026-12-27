import { bindIconHints } from './icon-hints.js';
import { mapControls, bindMapControls, renderMapFilters, mapOverview, transferIcon, icon, reportIcon, refreshIcon, calendarIcon } from './map-controls.js';
import { createPageNavigation } from './navigation.js';
import './styles.css';
import './map-controls.css';
import { version as appVersion } from '../package.json';
import { PRIVACY_NOTICE_VERSION, validPrivacySession } from './privacy.js';
import { api, auth, configured, config } from './connection.js';
import { generateReportPdf } from './prepare-report.js';
import {
  fixed,
  zones,
  intermediateZones,
  zone,
  cargoName,
  date,
  displayDate,
  base,
  allBeds,
  bedCode,
  validBed,
  change,
  restoreCase,
  summary,
  caseTasks,
  transferLabel,
  transferStages,
  transferDestinations,
  destinationSelection,
  eventDates,
  transferCycle,
  diagnosisTitle,
  sevenDays,
  demoData,
  stayDays,
  transferDelays,
  recentActivity,
  activityGroups,
  evolutionTime, orderedEvolutions,
  clockTime,
} from './model.js';
import { calculateStatistics, statsArchiveRow, transferPending, madridDay } from './statistics.js';
import { statisticsSnapshot, activityChart, comparisonPeriod, periodComparison, makeDailyReport } from './report-model.js';
import { createEvolutionDrafts, matchesBedSearch, briefSummary } from './pase-tools.js';
import { currentIndicators, indicatorTables, indicatorSettings, defaultIndicatorSettings, indicatorPercent } from './operational-statistics.js';
import { censusDistributions, chartPercent, percentFitsSlice, pieChartSvg } from './pie-charts.js';
import { desktopDocuments, decodePdfFile, downloadPdfFile, printPdfFile, loadManualPdf, disposePdfResources, sharePdfForPrinting } from './pdf-actions.js';
const $ = s => document.querySelector(s);
const e = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]
  );
const bedIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 19V6m18 13v-8a2 2 0 0 0-2-2H8v6m-5 0h18M3 19v-4m18 4v-4"/><path d="M5 9h3v6H5a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2Z"/></svg>';
const navigationIcons = {
  all: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  mine: '<path d="m12 2.6 2.6 5.8 6.3.8-4.6 4.3 1.1 6.3L12 16.7l-5.4 3.1 1.1-6.3-4.6-4.3 6.3-.8Z"/>',
  choose: '<path d="m2 5 2 2 3-4m4 2h10M2 12l2 2 3-4m4 2h10M2 19l2 2 3-4m4 2h10"/>',
  clear: '<path d="m4 15 9-11 9 8-8 9H9l-5-4Zm4-5 9 8m-3 3h9"/>',
  activity: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  stats: '<path d="M3 3v18h19"/><rect x="7" y="12" width="3" height="6" rx=".4"/><rect x="13" y="7" width="3" height="11" rx=".4"/><rect x="19" y="3" width="3" height="15" rx=".4"/>',
  demo: '<circle cx="12" cy="12" r="9"/><path d="m10 7 7 5-7 5Z"/>',
  options: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7"/>',
  archive: '<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v13h14V8m-10 4h6"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1M16 5a3.5 3.5 0 0 1 0 6.7M18 14a5 5 0 0 1 4 5v1"/>',
  registry: '<path d="M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6m-6 5h6"/>',
  logout: '<path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5M15.5 7l5 5-5 5M8.5 12h12"/>',
};
const navigationIcon = name => '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + navigationIcons[name] + '</svg>';
const navigationButton = (attributes, name, label) =>
  '<button type="button" class="nav-icon-button" ' + attributes + ' title="' + e(label) + '" aria-label="' + e(label) + '">' + navigationIcon(name) + '</button>';
let s = base(),
  selected = [],
  mode = 'all',
  cargo = 'all',
  area = [],
  hide = false,
  user = null,
  role = null,
  demo = false,
  archive = [],
  cursor = null,
  pending = false,
  timer,
  lastError = '',
  lastSync = null,
  statsPage = false,
  statsLoadId = 0,
  statsRange = 'seven',
  compareOpen = false, compareFrom = '',
  statsChart = 'cargo',
  statsStart = sevenDays()[0],
  statsEnd = date(),
  statsArchive = [],
  statsCursor = null,
  statsRevision = null,
  statsComplete = false,
  lastMapDay = null;
const indicatorSettingsKey = 'pase-statistics-indicators-v1';
let statsIndicatorSettings;
try { statsIndicatorSettings = indicatorSettings(JSON.parse(localStorage.getItem(indicatorSettingsKey)) || undefined); }
catch { statsIndicatorSettings = defaultIndicatorSettings(); }
const demoKey = 'pase_demo_fictional_v1';
const previousDemoKey = 'pase_demo_retired';
const privacySessionKey = 'pase_privacy_session_v1';
let privacySession = null, privacyAccepted = false;
let draftStorage;
try { draftStorage=sessionStorage; } catch {}
const evolutionDrafts=createEvolutionDrafts(draftStorage);
let evolutionDraftContext=null, bedSearch='';
const draftScope=()=>demo ? 'demo' : (user?.userId || '')+':'+(privacySession || '');
function captureEvolutionDraft() { evolutionDraftContext?.capture(); }
function pruneEvolutionDrafts() { evolutionDrafts.prune(draftScope(),Object.values(s.cases).map(c=>c.id)); }
// Only compare editable fields. No patient data is added to history or storage.
let modalChanged = () => false;
function watchModal(dialog) {
  const controls = [...dialog.querySelectorAll(
    '#caseform :is(input,textarea,select), #transfer-form :is(input,select), #task-text, ' +
    '#target, #move-new-code, #newbed, #restore-bed, .checkboxgrid input, #email'
  )].filter(field => !field.disabled && !field.readOnly);
  const value = field => field.type === 'checkbox' ? field.checked : field.value;
  const initial = controls.map(value);
  modalChanged = () => dialog.open && dialog.isConnected && (
    evolutionDraftContext?.changed() ||
    controls.some((field,i) => field.isConnected &&
      !(field.id === 'other-destination-input' && field.closest('label').hidden) &&
      (field.validity.badInput || value(field) !== initial[i]))
  );
}
function criteriaChanged() {
  return [...document.querySelectorAll('#indicator-settings input')].some(
    field => field.validity.badInput || field.value !== field.defaultValue
  );
}
// Keep the underlying form mounted while a decision is pending.
function confirmAction({title, message, accept, cancel = 'Cancelar', destructive = true}, onAccept, onCancel = () => {}) {
  const dialog = $('#unsaved');
  if (dialog.open) return;
  const previous = document.activeElement;
  const body = $('#modal[open] .modalbody');
  const back = $('#keep-editing'), proceed = $('#leave-editor');
  $('#unsaved-title').textContent = title;
  $('#unsaved-message').textContent = message;
  back.textContent = cancel;
  proceed.textContent = accept;
  proceed.className = destructive ? 'danger' : '';
  const finish = approved => {
    dialog.oncancel = back.onclick = proceed.onclick = null;
    dialog.close();
    if (approved && (!body || (body.isConnected && $('#modal').open))) return onAccept();
    onCancel();
    if (previous?.isConnected) previous.focus({preventScroll:true});
  };
  back.onclick = () => finish(false);
  dialog.oncancel = event => { event.preventDefault(); finish(false); };
  proceed.onclick = () => finish(true);
  dialog.showModal();
}
function askBeforeLeaving(leave, stay = () => {}, criteria = false) {
  if (criteria ? !criteriaChanged() : !modalChanged()) return leave();
  const draft = !criteria && !!evolutionDraftContext;
  confirmAction({
    title: 'Cambios sin guardar', cancel: 'Seguir editando',
    accept: draft ? 'Cerrar con borrador' : 'Descartar cambios', destructive: !draft,
    message: draft
      ? 'La evolución no se ha guardado en el registro. Si cierras, se conservará como borrador en esta pestaña durante la sesión.'
      : criteria ? 'Si sales, se perderán los cambios que no hayas aplicado a los criterios.'
      : 'Si sales ahora, se perderán los cambios que has hecho.',
  }, () => {
    if (!criteria) modalChanged = () => false;
    leave();
  }, stay);
}
window.addEventListener('beforeunload',event=>{
  captureEvolutionDraft();
  if(modalChanged() || criteriaChanged() || evolutionDrafts.has(draftScope()) || (demo && privacySession && evolutionDrafts.has(user?.userId + ':' + privacySession))) {event.preventDefault();event.returnValue='';}
});
const pageNavigation = createPageNavigation({
  history: window.history, events: window, url: () => location.href,
  canNavigate: () => demo || !!(user && privacyAccepted),
  renderMap: () => draw(), renderStatistics: () => showStats(),
  beforeTraverse: (proceed, undo) => {
    // A statistics case has its own history entry. Returning to the list
    // keeps the underlying criteria form intact.
    if ($('#unsaved')?.open || $('#modal[open] #modal-content')?.inert) undo();
    else if (modalChanged()) askBeforeLeaving(proceed, undo);
    else if (statsPage && window.history.state?.paseDePlanta?.view !== 'statistics')
      askBeforeLeaving(proceed, undo, true);
    else proceed();
  },
});
function clearPrivacySession() {
  invalidateRegistry();
  evolutionDraftContext=null; evolutionDrafts.clear();
  privacySession = null;
  privacyAccepted = false;
  try { sessionStorage.removeItem(privacySessionKey); } catch { /* Memory still clears. */ }
}
function preparePrivacySession() {
  privacyAccepted = false;
  try {
    const saved = JSON.parse(sessionStorage.getItem(privacySessionKey) || 'null');
    if (saved?.userId === user.userId && saved.version === PRIVACY_NOTICE_VERSION && validPrivacySession(saved.sessionId)) {
      privacySession = saved.sessionId;
      return;
    }
  } catch { /* Show the notice again when session storage cannot be read. */ }
  evolutionDrafts.clear();
  privacySession = crypto.randomUUID();
  try {
    sessionStorage.setItem(privacySessionKey, JSON.stringify({
      userId: user.userId, version: PRIVACY_NOTICE_VERSION, sessionId: privacySession,
    }));
  } catch { /* The acknowledgment remains valid for this page only. */ }
}
function checkedPrivacySession() {
  if (!user || !privacyAccepted || !validPrivacySession(privacySession))
    throw new Error('Acepta primero la advertencia de confidencialidad al entrar.');
  return privacySession;
}
let accessEpoch = 0;
const sessionValid = epoch => epoch === accessEpoch && !demo && !!user && privacyAccepted;
const readRequests = new Set();
function invalidateRegistry() {
  accessEpoch++;
  for (const controller of readRequests) controller.abort();
  readRequests.clear();
}
async function protectedRequest(send) {
  const epoch = accessEpoch;
  try {
    const result = await send();
    if (!sessionValid(epoch)) throw new Error('La sesión ha cambiado.');
    return result;
  } catch (error) {
    if (sessionValid(epoch) && [401,403].includes(error?.response?.status)) {
      // Clear protected UI synchronously, before any network sign-out work.
      void finishLogout('El acceso ha caducado o se ha retirado. Vuelve a identificarte.');
    }
    throw error;
  }
}
const registryApi = {
  async get(path, config = {}) {
    const controller = new AbortController();
    readRequests.add(controller);
    try {
      return await protectedRequest(() => api.get(path, { ...config, signal:controller.signal,
        params: { ...config.params, privacySession: checkedPrivacySession() } }));
    } finally { readRequests.delete(controller); }
  },
  post(path, body = {}) {
    return protectedRequest(() => api.post(path, { ...body, privacySession: checkedPrivacySession() }));
  },
  put(path, body = {}) {
    return protectedRequest(() => api.put(path, { ...body, privacySession: checkedPrivacySession() }));
  },
};
function privacyScreen(message = '') {
  if (!user || !['staff', 'admin', 'owner'].includes(role)) { loginScreen(); return; }
  privacyAccepted = false;
  shell('<main class="privacy-page"><section class="privacy-notice" aria-labelledby="privacy-title">' +
    '<p class="overline">ACCESO AL REGISTRO</p><h1 id="privacy-title">Confidencialidad de los pacientes</h1>' +
    '<p class="privacy-important">No se pueden introducir datos que permitan identificar a los pacientes.</p>' +
    '<p>No incluyas en ningún campo:</p><ul><li>Nombre y apellidos.</li>' +
    '<li>DNI, NIE, NUHSA o número de historia clínica.</li>' +
    '<li>Fecha de nacimiento, teléfono, domicilio o correo electrónico.</li>' +
    '<li>Otros datos o combinaciones de datos que permitan reconocer a la persona.</li></ul>' +
    '<p>No introduzcas datos identificativos de pacientes. Revisa los textos antes de pegarlos y evita detalles o combinaciones que permitan reconocer a la persona.</p>' +
    '<label class="check privacy-check"><input type="checkbox" id="privacy-check">' +
    '<span>He leído la advertencia y me comprometo a no introducir datos identificativos de pacientes.</span></label>' +
    '<p data-feedback="error" id="privacy-error" role="alert">' + e(message) + '</p>' +
    '<div class="privacy-actions"><button id="privacy-exit">No aceptar y salir</button>' +
    '<button id="privacy-accept" class="primary" disabled>Aceptar y acceder</button></div>' +
    '<p class="hint">Esta aceptación se solicita una vez por sesión.</p></section></main>');
  const check = $('#privacy-check'), button = $('#privacy-accept');
  check.onchange = () => { button.disabled = !check.checked; };
  $('#privacy-exit').onclick = logout;
  button.onclick = async () => {
    if (!check.checked || button.disabled) return;
    button.disabled = true;
    check.disabled = true;
    button.textContent = 'Comprobando acceso…';
    const acceptingUser = user.userId, acceptingSession = privacySession;
    $('#privacy-error').textContent = '';
    try {
      const result = (await api.post('/api/privacy/accept', {
        privacySession, version: PRIVACY_NOTICE_VERSION, accepted: true,
      })).data;
      if (user?.userId !== acceptingUser || privacySession !== acceptingSession || demo) return;
      if (result.accepted !== true || result.version !== PRIVACY_NOTICE_VERSION)
        throw new Error('No se pudo confirmar la aceptación. Vuelve a intentarlo.');
      privacyAccepted = true;
      button.textContent = 'Cargando mapa…';
      await loadRegistry();
    } catch (err) {
      if (user?.userId !== acceptingUser || privacySession !== acceptingSession || demo) return;
      privacyAccepted = false;
      if (err?.response?.status === 409) {
        clearPrivacySession();
        preparePrivacySession();
      }
      $('#privacy-error').textContent = fmtErr(err);
      button.textContent = 'Aceptar y acceder';
      check.disabled = false;
      button.disabled = !check.checked;
    }
  };
}
// Keep only active admissions, even if a bed has already been reused.
let activeBytes = 0;
function validateCensus(next,ids) {
  const validList = a => Array.isArray(a) && a.every(x => typeof x === 'string');
  const object = x => x && typeof x === 'object' && !Array.isArray(x);
  const items = (xs,field) => xs == null || (Array.isArray(xs) &&
    xs.every(x => object(x) && typeof x[field] === 'string'));
  if (!object(next) || !Number.isSafeInteger(next.revision) || next.revision < 0 ||
      !object(next.cases) || !validList(next.extra) || !validList(ids) ||
      !items(next.recentEvents,'at') || Object.entries(next.cases).some(([bed,c]) =>
        !object(c) || c.bed !== bed || typeof c.id !== 'string' || !c.id ||
        typeof c.diagnosis !== 'string' || typeof c.admission !== 'string' ||
        !items(c.evolutions,'text') || !items(c.tasks,'text') || !items(c.transferEvents,'stage')))
    throw new Error('El mapa recibido está incompleto. Actualiza el registro antes de continuar.');
}
function setCensus(next, ids = selected) {
  validateCensus(next,ids);
  const active = new Set(Object.values(next.cases).map(c => c.id));
  if (active.size !== Object.keys(next.cases).length) throw new Error('El mapa recibido contiene ingresos duplicados. Vuelve a actualizar.');
  const nextSelection = ids.filter(id => active.has(id));
  activeBytes = new TextEncoder().encode(JSON.stringify(next)).length;
  s = next;
  selected = nextSelection;
}
async function loadRegistry() {
  const loadingUser = user?.userId, loadingSession = privacySession;
  const { census, caseIds } = (await registryApi.get('/api/my-census')).data;
  if (!privacyAccepted || user?.userId !== loadingUser || privacySession !== loadingSession || demo) return;
  setCensus(census, caseIds ?? null);
  synced();
  pruneEvolutionDrafts();
  pageNavigation.restore();
  clearInterval(timer);
  timer = setInterval(() => {
    if (privacyAccepted && !document.hidden && !pending && !documentOperations && !$('#modal')?.open) refresh(false);
  }, 30000);
  window.removeEventListener('focus', refreshOnFocus);
  window.addEventListener('focus', refreshOnFocus);
}
function refreshOnFocus() {
  if (!demo && privacyAccepted && !pending && !documentOperations && !$('#modal')?.open) refresh(false);
}

function fmtErr(err) {
  const message = typeof err === 'string' ? err : err?.response?.data?.error || err?.response?.data?.message || err?.message;
  if (err?.name === 'TimeoutError') return 'El servidor ha tardado demasiado en responder.';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message))
    return 'No se pudo conectar con el servidor. Comprueba la conexión.';
  return typeof message === 'string' && message.trim() ? message : 'No se pudo completar la operación.';
}
const feedbackTimers = new WeakMap();
function feedback(el, kind, message, duration = 0) {
  if (!el) return;
  clearTimeout(feedbackTimers.get(el));
  delete el.dataset.source;
  el.dataset.feedback = kind;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.setAttribute('aria-live', kind === 'error' ? 'assertive' : 'polite');
  el.textContent = message;
  if (duration) feedbackTimers.set(el, setTimeout(() => {
    if (el.textContent === message) el.textContent = '';
    feedbackTimers.delete(el);
  }, duration));
}
let syncProblem = '';
function showSync() {
  if (demo) return status('Demostración local');
  const stamp = lastSync ? clockTime(lastSync) : '';
  if (syncProblem) return status(syncProblem + (stamp ? ' Última sincronización correcta · ' + stamp : ''),true);
  status(stamp ? 'Sincronizado · ' + stamp : 'Pendiente de sincronización');
}
function synced() {
  lastSync = Date.now();
  syncProblem = '';
  showSync();
}
function status(text, error = false) {
  const el = $('#status');
  if (!el) return;
  if (error && $('#save-notice')) $('#save-notice').textContent = '';
  feedback(el, error ? 'error' : 'plain', text);
  el.classList.toggle('synced', !error && text.startsWith('Sincronizado'));
}
function notifySuccess(text) {
  const notice = $('#modal[open] #modal-error') || $('#save-notice');
  if (notice) feedback(notice, 'success', text, 4000);
}
function savedMessage(change) {
  const tasks = {add:'Pendiente añadido.', remove:'Pendiente eliminado.',
    toggle:change.done ? 'Pendiente completado.' : 'Pendiente reabierto.'};
  const messages = {trashEvolution:'Evolución enviada a la papelera.', restoreEvolution:'Evolución recuperada.', admit:'Ingreso registrado.', edit:'Ficha guardada.', evolve:'Evolución guardada.',
    move:'Cambio de cama registrado.', discharge:'Alta registrada.', restore:'Ingreso recuperado.',
    addBed:'Cama añadida.', removeBed:'Cama eliminada.', task:tasks[change.taskAction],
    transfer:change.stage === 'declined' ? 'Denegación registrada.' : 'Traslado actualizado.'};
  const text = messages[change.action] || 'Cambios guardados.';
  return demo ? 'Demostración · ' + text : text;
}
function footer() {
  return `<footer>
    <a class="author" href="https://rafaelbustamante.com" target="_blank" rel="noopener">
      <img src="./resources/rafael.webp" alt="">
      <span><strong>Rafael Bustamante Toledo</strong><small>Neurólogo vascular<span>Desarrollador de apps médicas</span></small></span>
    </a>
    <span class="footer-meta">Ictus GPS · Pase de Planta<small>Versión ${e(appVersion)}</small></span>
  </footer>`;
}
function header() {
  return (
    '<header><div class="brand"><img src="./resources/cama-512.png" alt="">' +
    '<img class="hospital-logo" src="./resources/HRU_Malaga_blanco.png" width="2068" height="512" alt="Hospital Universitario Regional de Málaga"></div>' +
    '<strong class="brand-title">Pase de Planta</strong>' +
    '<div class="headright">' +
    (demo
      ? '<span class="chip">Demostración ficticia</span>'
      : user
        ? '<span>' + e(user.name || 'Profesional') + '</span>'
        : '') +
    (demo || user
      ? navigationButton('id="logout"', 'logout', demo ? 'Salir de prueba' : 'Cerrar sesión')
      : '') +
    '</div></header>'
  );
}
// Both the view and the editor must still be the ones that requested a dialog.
let dialogSequence = 0;
function shell(html) {
  dialogSequence++;
  summaryJob?.abort();
  captureEvolutionDraft(); evolutionDraftContext=null;
  modalChanged = () => false;
  $('#app').innerHTML =
    header() +
    html +
    footer() +
    '<div id="save-notice" role="status" aria-atomic="true"></div>' +
    '<dialog id="modal"><div id="modal-content"></div></dialog>' +
    '<dialog id="unsaved" role="alertdialog" aria-labelledby="unsaved-title" aria-describedby="unsaved-message">' +
    '<div class="modalhead"><h2 id="unsaved-title">Cambios sin guardar</h2></div>' +
    '<p class="modalbody" id="unsaved-message"></p><div class="modalfoot">' +
    '<button type="button" class="primary" id="keep-editing" autofocus>Seguir editando</button>' +
    '<button type="button" id="leave-editor"></button></div></dialog>';
  $('#logout')?.addEventListener('click', () => askBeforeLeaving(logout, undefined, true));
}
function alertPanel(text) {
  return '<div role="alert" data-feedback="error">' + e(text) + '</div>';
}
function loginScreen(msg = '', creating = false, kind = 'error', email = '') {
  const title = creating ? 'Crear mi cuenta' : 'Acceso del equipo';
  shell('<main class="welcome access-page"><div class="intro"><div class="intro-heading"><img src="./resources/cama-512.png" alt=""><h1>Lo esencial, <span>a pie de cama.</span></h1></div><p class="intro-tagline">Consulta la información de tus pacientes, registra su evolución y coordina las tareas pendientes con el resto del equipo.</p><div class="features"><span>Mapa de camas</span><span>Evolución clínica</span><span>Tareas y traslados</span></div></div><section class="login">' +
    (configured ? infoHeading('access-help', title, 'Utiliza el correo autorizado por el responsable del equipo. No es necesario que sea de Gmail. Si ya tienes cuenta, entra con tu contraseña.', 'h2') : '<h2>' + title + '</h2>') +
    '<p id="access-message" role="status"></p>' +
    (!configured ? '<p role="status" data-feedback="info">La conexión del registro compartido está pendiente. Ya puedes probar todas las funciones con los casos ficticios de la demostración local.</p>' :
      '<div class="access-switch">' + (creating ? '¿Ya tienes cuenta?' : '¿Es tu primera vez?') +
      '<button type="button" id="toggle-account">' + (creating ? 'Entrar' : 'Crear mi cuenta') + '</button></div>' +
      (creating ? '<p class="account-hint">Usa el correo que ha autorizado el responsable del equipo. Después, abre el enlace de confirmación que recibirás por correo.</p>' : '') +
      '<form id="access-form">' +
      (creating ? '<label>Nombre profesional<input id="access-name" autocomplete="name" maxlength="120" required></label>' : '') +
      '<label>Correo electrónico<input id="access-email" type="email" autocomplete="username" autocapitalize="none" required></label><label>Contraseña<input id="access-password" type="password" ' +
      (creating ? 'autocomplete="new-password" aria-describedby="password-rule"' : 'autocomplete="current-password"') + ' minlength="12" maxlength="128" required>' +
      (creating ? '<span id="password-rule" class="tiny">Utiliza al menos 12 caracteres.</span>' : '') +
      '</label><button id="signin" class="primary wide" type="submit">' + (creating ? 'Crear mi cuenta' : 'Entrar') + '</button></form>' +
      (!creating ? '<button id="recover" class="wide">He olvidado la contraseña</button>' : '') +
      (config.googleEnabled ? '<button id="google" class="wide">Continuar con Google</button>' : '')) +
    '<button id="demo" class="wide">' + navigationIcon('demo') + 'Probar con casos ficticios</button></section></main>');
  const notice = $('#access-message'), address = $('#access-email');
  if (msg) feedback(notice, kind, msg);
  $('#demo').onclick = startDemo;
  if (!configured) return;
  address.value = email;
  $('#toggle-account').onclick = () => {
    loginScreen('', !creating, 'error', address.value);
    $('#toggle-account').focus();
  };
  const submit = $('#signin'), buttons = $('.login').querySelectorAll('button:not(.stats-info)');
  const busy = (button, text) => {
    const original = button.textContent;
    buttons.forEach(b => b.disabled = true);
    notice.textContent = '';
    button.textContent = text;
    return () => {
      button.textContent = original;
      buttons.forEach(b => b.disabled = false);
    };
  };
  $('#access-form').onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled || !event.currentTarget.reportValidity()) return;
    const name = $('#access-name')?.value.trim();
    if (creating && !name) {
      feedback(notice, 'error', 'Escribe tu nombre profesional.');
      $('#access-name').focus();
      return;
    }
    const account = address.value.trim(), password = $('#access-password').value;
    const ready = busy(submit, creating ? 'Creando cuenta…' : 'Entrando…');
    try {
      clearPrivacySession();
      if (creating) {
        const active = await auth.signUp(account, password, name);
        if (!active) {
          loginScreen('Revisa tu correo y abre el enlace de confirmación. Si no lo encuentras, mira en correo no deseado. Después entra con tu contraseña.', false, 'info', account);
          return;
        }
      } else await auth.signIn(account, password);
      await boot();
    } catch (error) { feedback(notice, 'error', fmtErr(error)); }
    finally { ready(); }
  };
  $('#recover')?.addEventListener('click', async event => {
    if (!address.value.trim() || !address.checkValidity()) {
      feedback(notice, 'info', 'Escribe el correo de tu cuenta y vuelve a pulsar «He olvidado la contraseña».');
      address.focus();
      return;
    }
    const ready = busy(event.currentTarget, 'Solicitando enlace…');
    try { await auth.reset(address.value.trim()); feedback(notice, 'info', 'Si existe una cuenta con ese correo, recibirás instrucciones para recuperar la contraseña.'); }
    catch (error) { feedback(notice, 'error', fmtErr(error)); }
    finally { ready(); }
  });
  $('#google')?.addEventListener('click', async () => { try { await auth.google(); } catch (error) { feedback(notice, 'error', fmtErr(error)); } });
}
function recoveryScreen() {
  shell('<main class="welcome"><section class="login"><h1>Nueva contraseña</h1><form id="recovery-form"><label>Contraseña de al menos 12 caracteres<input type="password" id="new-password" minlength="12" maxlength="128" autocomplete="new-password" required></label><button class="primary" type="submit">Guardar contraseña</button></form><p id="recovery-status" role="status"></p></section></main>');
  $('#recovery-form').onsubmit = async event => {
    event.preventDefault(); const button = event.target.querySelector('button'); button.disabled = true;
    try { await auth.updatePassword($('#new-password').value); history.replaceState(null, '', location.pathname); clearPrivacySession(); await boot(); }
    catch (error) { feedback($('#recovery-status'), 'error', fmtErr(error)); button.disabled = false; }
  };
}
function logout() {
  captureEvolutionDraft();
  if (!evolutionDrafts.has(draftScope())) return finishLogout();
  confirmAction({title:'Cerrar sesión', message:'Se eliminarán los borradores de evolución que no hayas guardado.',
    accept:'Cerrar sesión'}, finishLogout);
}
async function finishLogout(reason = '') {
  if (typeof reason !== 'string') reason = '';
  disposePdfResources();
  clearInterval(timer);
  window.removeEventListener('focus', refreshOnFocus);
  statsPage = false;
  pageNavigation.rendered('map');
  statsLoadId++;
  const endingPrivacySession = privacySession;
  const wasDemo = demo;
  const returnToRegistry = wasDemo && !!sessionStorage.getItem('pase_demo_return_v1');
  if (wasDemo) {
    sessionStorage.removeItem(demoKey);
    sessionStorage.removeItem('pase_demo_return_v1');
  }
  if (returnToRegistry) {
    invalidateRegistry();
    privacyAccepted = false;
    evolutionDraftContext = null;
    evolutionDrafts.prune('demo', []);
  } else clearPrivacySession();
  reportArchiveCases.clear();
  demo = false;
  user = null;
  role = null;
  s = base();
  archive = [];
  statsArchive = [];
  compareOpen = false; compareFrom = '';
  selected = []; mode = 'all'; cargo = 'all'; area = []; hide = false; bedSearch=''; lastSync = null; syncProblem = '';
  if (returnToRegistry) return boot(); // Revalidate identity and consent before displaying anything.
  loginScreen(reason);
  if (!wasDemo) {
    if (validPrivacySession(endingPrivacySession)) {
      try { await api.post('/api/privacy/end', { privacySession: endingPrivacySession }); }
      catch { /* Local access is already closed; still clear the authentication session. */ }
    }
    try { await auth.signOut(); }
    catch (err) { loginScreen('No se pudo completar el cierre de sesión. ' + fmtErr(err)); }
  }
}
function startDemo() {
  if (!demo && privacyAccepted && user) sessionStorage.setItem('pase_demo_return_v1', '1');
  invalidateRegistry();
  reportArchiveCases.clear();
  privacyAccepted = false;
  clearInterval(timer);
  demo = true;
  mode = 'all'; cargo = 'all'; area = []; hide = false; bedSearch = '';
  try {
    const d =
      JSON.parse(sessionStorage.getItem(demoKey) || 'null') || demoData();
    setCensus(d.s, d.caseIds ?? d.selected.map(bed => d.s.cases[bed]?.id));
    archive = d.archive;
    demoCounts = d.counts;
  } catch {
    const d = demoData();
    setCensus(d.s, []);
    archive = d.archive;
    demoCounts = d.counts;
  }
  keepDemo();
  pageNavigation.restore();
  timer = setInterval(() => {
    if (!demo || document.hidden || pending || documentOperations || $('#modal')?.open || criteriaChanged()) return;
    if (statsPage && lastStatisticsDay !== date()) showStats();
    else if (!statsPage && lastMapDay !== date()) renderMap();
  },30000);
}
let demoCounts = {};
function keepDemo() {
  sessionStorage.setItem(
    demoKey,
    JSON.stringify({ s, archive, caseIds: selected, counts: demoCounts })
  );
}
async function boot() {
  if (sessionStorage.getItem(demoKey) || sessionStorage.getItem(previousDemoKey)) {
    if (sessionStorage.getItem(previousDemoKey)) {
      // Preserve the previous local example separately; never touch the shared census.
      sessionStorage.setItem(previousDemoKey + '_backup', sessionStorage.getItem(previousDemoKey));
      sessionStorage.removeItem(previousDemoKey);
    }
    startDemo();
    return;
  }
  shell('<main class="welcome"><p>Comprobando acceso…</p></main>');
  try {
    user = await auth.getUser();
    if (!user) {
      clearPrivacySession();
      loginScreen();
      return;
    }
    if (new URLSearchParams(location.search).get('recovery') === '1') { recoveryScreen(); return; }
    const me = (await api.get('/api/me')).data;
    role = me.role;
    user.noteCustodian = me.noteCustodian === true && me.userId === user.userId;
    if (!['staff', 'admin', 'owner'].includes(role)) {
      clearPrivacySession();
      shell(
        '<main class="welcome"><section class="login"><h2>Cuenta sin autorización</h2><p>Comprueba que has usado el correo autorizado por el responsable del equipo. Si es correcto, pídele que revise el acceso. No tienes acceso a los datos del registro.</p><button class="primary wide" id="change-account">Entrar con otra cuenta</button><button class="wide" id="demo">Ver demostración ficticia</button></section></main>'
      );
      $('#change-account').onclick = logout;
      $('#demo').onclick = startDemo;
      return;
    }
    preparePrivacySession();
    const acknowledgment = (await api.get('/api/privacy/status', {
      params: { privacySession },
    })).data;
    if (acknowledgment.accepted === true && acknowledgment.version === PRIVACY_NOTICE_VERSION) {
      privacyAccepted = true;
      await loadRegistry();
    } else privacyScreen();
  } catch (err) {
    if (user || !$('#access-message')) loginScreen('No se pudo comprobar el acceso. ' + fmtErr(err));
  }
}
let lastStatisticsDay = null;
let refreshSequence = 0;
async function refresh(force = true) {
  if (demo || !privacyAccepted || !user) return;
  if (pending) return;
  const refreshingSession = privacySession, epoch = accessEpoch, requestNo = ++refreshSequence;
  try {
    const previous = s, previousSelection = selected;
    const { census: x, caseIds } = (await registryApi.get('/api/my-census')).data;
    if (requestNo !== refreshSequence || pending || previous !== s || previousSelection !== selected || $('#unsaved')?.open) return;
    if (!privacyAccepted || privacySession !== refreshingSession || !user || demo) return;
    if ($('#modal')?.open || criteriaChanged()) return;
    validateCensus(x,caseIds);
    const changed = selected.length !== caseIds.length || caseIds.some((id,i) => selected[i] !== id);
    if (x.revision !== s.revision || changed || force || (statsPage && lastStatisticsDay !== date())) {
      const wasResetting = !!s.resetJob;
      setCensus(x, caseIds);
      pruneEvolutionDrafts();
      if (wasResetting || s.resetJob) draw();
      else if (statsPage) showStats();
      else renderMap();
    } else if (!statsPage && lastMapDay !== date()) {
      renderMap();
    }
    synced();
  } catch (err) {
    if (!sessionValid(epoch) || requestNo !== refreshSequence) return;
    syncProblem = 'No se ha podido actualizar el mapa. ' + fmtErr(err);
    showSync();
  }
}
function secondaryMenu() {
  if (demo || role !== 'owner')
    return navigationButton('id="archive"', 'archive', 'Archivo');
  return '<details id="secondary-menu" class="secondary-menu">' +
    '<summary class="nav-icon-button" title="Opciones" aria-label="Opciones">' + navigationIcon('options') + '</summary><div class="secondary-menu-panel" role="group" aria-label="Opciones del registro">' +
    '<button type="button" id="archive">' + navigationIcon('archive') + 'Archivo</button>' +
    (canManageNotes() ? '<button type="button" id="note-bin">' + navigationIcon('trash') + 'Papelera de evoluciones</button>' : '') +
    '<button type="button" id="team">' + navigationIcon('team') + 'Equipo</button>' +
    '<button type="button" id="resetRegistry" class="danger">' + navigationIcon('registry') + 'Registro</button>' +
    '</div></details>';
}
document.addEventListener('click', event => {
  const menu = $('.secondary-menu[open]');
  if (!menu) return;
  if (!menu.contains(event.target)) menu.open = false;
  else if (event.target.closest?.('button')) {
    menu.open = false;
    if (menu.classList.contains('document-menu')) menu.querySelector('summary').focus({ preventScroll: true });
  }
});
document.addEventListener('keydown', event => {
  const menu = $('.secondary-menu[open]');
  if (event.key === 'Escape' && menu?.open) {
    event.preventDefault();
    menu.open = false;
    menu.querySelector('summary').focus();
  }
});
// The guide is optional and its preference contains no account or clinical information.
const hiddenGuides = new Set();
const guideKey = () => demo ? 'pase_first_demo_v1' : 'pase_first_map_v1';
function showFirstSteps() {
  if (selected.length || hiddenGuides.has(guideKey())) return false;
  try { return localStorage.getItem(guideKey()) !== 'closed'; }
  catch { return true; }
}
function firstSteps() {
  return '<ol class="first-steps">' +
    '<li>' + navigationIcon('choose') + '<div>En <b>Seleccionar</b>, marca los pacientes y guarda tu lista personal.</div></li>' +
    '<li>' + bedIcon + '<div>Toca una cama y pulsa <b>＋&nbsp;Evolución</b> para escribir una nota.</div></li>' +
    '<li>' + reportIcon + '<div>En <b>Resumen</b>, elige los pacientes y el formato del pase.</div></li></ol>';
}
function firstPassPanel() {
  if (!showFirstSteps()) return '';
  return '<aside class="first-pass" aria-labelledby="first-title"><div class="first-heading">' +
    '<h2 id="first-title">Tu primer pase</h2><button type="button" id="hide-first" aria-label="Cerrar guía del primer pase">×</button></div>' +
    firstSteps() + '<p>Para registrar un ingreso, pulsa <b>Añadir paciente</b> en una cama vacía. Usa <b>Añadir cama</b> solo si la cama no existe en el mapa.</p></aside>';
}
function hideFirstPass() {
  const panel = $('.first-pass');
  if (!panel) return;
  const key = guideKey();
  hiddenGuides.add(key);
  try { localStorage.setItem(key, 'closed'); } catch { /* The in-memory preference still applies. */ }
  panel.remove();
}
function draw() {
  if (!demo && !privacyAccepted) { privacyScreen(); return; }
  pageNavigation.rendered('map');
  statsPage = false;
  statsLoadId++;
  if (!demo && s.resetJob) {
    shell('<main class="welcome"><section class="login"><h2>Limpieza del registro en curso</h2>' +
      '<p>La edición está temporalmente bloqueada mientras se eliminan los datos anteriores.</p>' +
      (role === 'owner' ? '<button id="resumeReset" class="primary wide">Continuar limpieza</button>' : '') +
      '<button id="refreshReset" class="wide">Actualizar estado</button><p id="status"></p></section></main>');
    $('#resumeReset')?.addEventListener('click', () => continueReset());
    $('#refreshReset').onclick = () => refresh();
    return;
  }
  shell(
    '<main class="dashboard map-page"><h1 class="sr-only">Mapa de camas</h1>' +
      mapOverview() +
      (demo ? '<div class="pilot">Demostración local · Los cambios no llegan al servidor.</div>' : '') +
      firstPassPanel() +
      '<div class="nav">' +
      '<div class="nav-row nav-selection" role="group" aria-label="Selección de pacientes">' +
      navigationButton('data-mode="all"', 'all', 'Todos') + navigationButton('data-mode="mine"', 'mine', 'Mis pacientes') +
      navigationButton('id="selectBeds"', 'choose', 'Seleccionar') + navigationButton('id="clearSelection" disabled', 'clear', 'Limpiar') + '</div>' +
      '<div class="nav-row nav-actions' + (demo ? ' demo-actions' : '') + '" role="group" aria-label="Herramientas del registro">' +
      navigationButton('id="activity24"', 'activity', 'Últimas 24 horas') + navigationButton('id="stats"', 'stats', 'Estadísticas') +
      (!demo ? navigationButton('id="openDemo"', 'demo', 'Demo') : '') +
      secondaryMenu() +
      '</div></div>' +
      '<p id="census-size" class="activity-notice" hidden></p>' +
      mapControls(demo) + '<div id="map"></div></main>'
  );
  showSync();
  bindMapControls($('.controls'), applyMapFilters);
  document.querySelectorAll('[data-mode]').forEach(button => {
    button.onclick = () => applyMapFilters({mode:button.dataset.mode});
  });
  $('#hide-first')?.addEventListener('click', () => {
    hideFirstPass();
    $('#selectBeds').focus({preventScroll:true});
  });
  $('#selectBeds').onclick = choose;
  $('#clearSelection').onclick = clearSelectedPatients;
  $('#activity24').onclick = showActivity;
  $('#note-bin')?.addEventListener('click',()=>openNoteBin());
  $('#archive').onclick = () => openArchive();
  $('#stats').onclick = showStats;
  $('#team')?.addEventListener('click', showTeam);
  $('#openDemo')?.addEventListener('click', startDemo);
  $('#resetRegistry')?.addEventListener('click', resetMenu);
  $('#allSummary').onclick = () => showAllSummary();
  $('#addBed').onclick = addBed;
  $('#refresh').onclick = () => refresh();
  $('#transferList').onclick = transfers;
  $('#help').onclick = help;
  renderMap();
}
function applyMapFilters(patch) {
  ({area, cargo, hide, mode, search:bedSearch} = {area, cargo, hide, mode, search:bedSearch, ...patch});
  renderMap();
}
function visibleBeds() {
  return allBeds(s).filter(
    b =>
      matchesBedSearch(b,s.cases[b],bedSearch) &&
      (mode !== 'mine' || selected.includes(s.cases[b]?.id)) &&
      (!area.length || area.includes(zone(b))) &&
      (!hide || s.cases[b]) &&
      (cargo === 'all' ||
        (s.cases[b]
          ? s.cases[b].cargo === cargo
          : zone(b) === 'ui'
            ? cargo === 'ictus'
            : true))
  );
}
function renderMap() {
  if (!demo && !privacyAccepted) return;
  $('#clearSelection').disabled = selected.length === 0;
  const warning = $('#census-size');
  if (warning && !demo && role === 'owner') {
    warning.hidden = activeBytes < 1024*1024;
    warning.textContent = warning.hidden ? '' : 'El censo con evoluciones ocupa ' +
      (activeBytes/1048576).toLocaleString('es-ES',{maximumFractionDigits:1}) +
      ' MB por consulta. Revisa los tiempos de sincronización y la capacidad del servicio.';
  }
  lastMapDay = date();
  $('#map-day').dateTime = lastMapDay;
  $('#map-day').textContent = displayDate(lastMapDay);
  // Service totals are independent of map filters. Location and clinical responsibility can overlap.
  const cases = Object.values(s.cases);
  const guide = $('.first-pass');
  if (guide && selected.length) hideFirstPass();
  else if (guide) {
    guide.querySelector('ol').hidden = !cases.length;
    guide.querySelector('p').hidden = !!cases.length;
  }
  $('#count-unit').textContent = cases.filter(c => zone(c.bed) === 'ui').length;
  $('#count-ward').textContent = cases.filter(c => c.cargo === 'ictus' && zone(c.bed) !== 'ui').length;
  $('#count-general').textContent = cases.filter(c => c.cargo === 'general').length;
  $('#count-ectopic').textContent = cases.filter(c => !['ui', 'ward'].includes(zone(c.bed))).length;
  document
    .querySelectorAll('[data-mode]')
    .forEach(b => {
      const active = b.dataset.mode === mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  const beds = visibleBeds();
  renderMapFilters($('.controls'), {area, cargo, hide, mode, search:bedSearch}, applyMapFilters);
  $('#bed-search-count').textContent = bedSearch.trim()
    ? beds.length + (beds.length === 1 ? ' cama coincidente' : ' camas coincidentes') : '';
  const renderZone = ([z, label, description], grouped = false) => {
    const bs = beds.filter(b => zone(b) === z);
    if (!bs.length && !area.length) return '';
    const heading = grouped ? 'h3' : 'h2';
    const title = grouped ? z.toUpperCase() : label;
    return (
      '<section class="' + (grouped ? 'intermediate-unit' : 'zone') + '">' +
      '<div class="zonehead">' +
      (description ? infoTitle('zone-help-' + z, title, heading) : '<' + heading + '>' + e(title) + '</' + heading + '>') +
      '<span>' +
      bs.filter(b => s.cases[b]).length + ' ocupadas / ' + bs.length +
      '</span></div>' + (description ? infoPanel('zone-help-' + z, description) : '') +
      '<div class="bedgrid">' +
      (bs.length ? bs.map(card).join('') :
        '<p class="muted">No hay camas con estos filtros.</p>') +
      '</div></section>'
    );
  };
  const visibleZones = zones.filter(([z]) => !area.length || area.includes(z));
  const midZones = visibleZones.filter(([z]) => intermediateZones.includes(z));
  const intermediatePanels = midZones.map(entry => renderZone(entry, true)).join('');
  const intermediatePanel = intermediatePanels
    ? '<section class="zone intermediate-zone" aria-labelledby="intermediate-heading">' +
      '<h2 id="intermediate-heading">Ectópicos · Unidades intermedias y recuperación</h2>' +
      intermediatePanels + '</section>'
    : '';
  $('#map').innerHTML = mode === 'mine' && !selected.length
    ? '<section class="empty"><p>No tienes pacientes seleccionados.</p>' +
      (cases.some(c => cargo === 'all' || c.cargo === cargo) ? '<button id="choose-empty" class="primary">Seleccionar pacientes</button> ' : '') +
      '<button id="show-all-empty">Ver todas las camas</button></section>'
    : visibleZones.map(entry => {
      if (!intermediateZones.includes(entry[0])) return renderZone(entry);
      return entry[0] === midZones[0]?.[0] ? intermediatePanel : '';
    }).join('') ||
    '<section class="empty">No hay camas visibles. Cambia los filtros o selecciona pacientes para tu pase.</section>';
  $('#choose-empty')?.addEventListener('click', choose);
  $('#show-all-empty')?.addEventListener('click', () => applyMapFilters({mode:'all',area:[],cargo:'all',hide:false,search:''}));
  document
    .querySelectorAll('[data-open]')
    .forEach(b => (b.onclick = () => openCase(b.dataset.open)));
  document
    .querySelectorAll('[data-summary]')
    .forEach(
      b => (b.onclick = () => showSummary([s.cases[b.dataset.summary]]))
    );
  document
    .querySelectorAll('[data-discharge]')
    .forEach(b => (b.onclick = () => discharge(b.dataset.discharge)));
  document
    .querySelectorAll('[data-remove]')
    .forEach(b => (b.onclick = () => removeBed(b.dataset.remove)));

}
function card(b) {
  const c = s.cases[b];
  return (
    '<article class="bed ' +
    (c ? c.cargo : zone(b) === 'ui' ? 'ictus emptybed' : 'emptybed') +
    (c?.vigilance ? ' watch-active' : '') +
    '"><button class="bedmain" data-open="' +
    e(b) +
    '"><div class="bedcode">' +
    bedIcon +
    '<strong>' +
    e(b) +
    '</strong>' +
    (selected.includes(c?.id) ? '<span class="selectedmark">✓</span>' : '') +
    '</div>' +
    (c
      ? '<span class="tag">' +
        cargoName(c.cargo) +
        '</span><div class="sex">' +
        (c.sex === 'Varón' ? '♂' : c.sex === 'Mujer' ? '♀' : '◌') +
        ' ' +
        e(c.sex) +
        (c.age !== null ? ' · ' + c.age + ' años' : '') +
        '</div><div class="stay-label" title="Días naturales desde la fecha de ingreso">Estancia: ' +
        e(stayLabel(c)) + '</div><h3>' +
        e(diagnosisTitle(c.diagnosis)) +
        '</h3>' +
        cardNotices(c)
      : '<p class="muted">Sin caso cargado</p><span class="addpatient">＋ Añadir paciente</span>') +
    '</button>' +
    (c
      ? '<div class="bedbuttons"><button data-summary="' +
        e(b) +
        '">Resumen</button><button class="danger" data-discharge="' +
        e(b) +
        '">Alta</button></div>'
      : !fixed.includes(b)
        ? '<button data-remove="' +
          e(b) +
          '" class="delete">Eliminar cama</button>'
        : '') +
    '</article>'
  );
}
function modal(title, body, actions = '', explanation = '') {
  dialogSequence++;
  summaryJob?.abort();
  captureEvolutionDraft(); evolutionDraftContext=null;
  disposePdfResources();
  const d = $('#modal');
  $('#save-notice').textContent = '';
  d.onclose = () => {if(!d.open){captureEvolutionDraft();evolutionDraftContext=null;}disposePdfResources();};
  d.oncancel = event => {
    event.preventDefault();
    if (d.querySelector('#modal-content').inert) return;
    const menu = d.querySelector('.document-menu[open]');
    if (!menu) {
      if (!dismissInfo(d)) close();
      return;
    }
    menu.open = false;
    menu.querySelector('summary').focus();
  };
  $('#modal-content').innerHTML =
    '<div class="modalhead">' +
    (explanation ? infoTitle('modal-help', title, 'h2') : '<h2>' + e(title) + '</h2>') +
    '<button id="close" aria-label="Cerrar">×</button></div>' +
    '<div id="modal-error" role="alert" aria-atomic="true"></div>' +
    '<div class="modalbody">' + (explanation ? infoPanel('modal-help', explanation) : '') + body + '</div>' +
    (actions ? '<div class="modalfoot">' + actions + '</div>' : '');
  $('#close').onclick = close;
  d.classList.toggle('confirm-step', !!d.querySelector('#confirm.danger, #resetCommit, #restore-confirm'));
  const cancel = d.classList.contains('confirm-step') && d.querySelector('#cancel, #resetBack, #restore-cancel');
  if (cancel) cancel.setAttribute('autofocus','');
  watchModal(d);
  if (!d.open) d.showModal();
  else if (cancel) cancel.focus({preventScroll:true});
}
function merror(err) {
  const el = $('#modal[open] #modal-error');
  if (el) feedback(el, 'error', fmtErr(err));
  else status(fmtErr(err), true);
}
function close() {
  askBeforeLeaving(() => {
    if (statsPage && pageNavigation.closeStatisticsCase()) return;
    dismissModal();
  });
}
function dismissModal() {
  dialogSequence++;
  modalChanged = () => false;
  summaryJob?.abort();
  captureEvolutionDraft(); evolutionDraftContext=null;
  $('#modal').querySelector('.document-menu[open]')?.removeAttribute('open');
  if ($('#modal').open) $('#modal').close();
}
async function mutate(m, afterSave) {
  if (!demo && !privacyAccepted) { privacyScreen(); return; }
  if (pending) return;
  pending = true;
  const editing = $('#modal[open] #modal-content');
  if ($('#save-notice')) $('#save-notice').textContent = '';
  if (editing) $('#modal-error').textContent = '';
  if (editing) editing.inert = true;
  const mutationSession = privacySession, mutationUser = user?.userId;
  const statisticsDialog = statsPage ? $('#modal') : null;
  const statisticsBody = statisticsDialog?.querySelector('.modalbody');
  const request = {
    ...m,
    revision: s.revision,
    requestId: crypto.randomUUID(),
  };
  try {
    if (demo) {
      const r = request.action==='restore' ? restoreCase(s,archive.find(c=>c.id===request.archiveId),request.bed,'Demostración') : change(s, request, 'Demostración');
      setCensus(r.next);
      if (r.archive) archive.push(r.archive);
      if (r.archiveId) archive=archive.filter(c=>c.id!==r.archiveId);
      if (r.admission)
        demoCounts[r.admission] = (demoCounts[r.admission] || 0) + 1;
      keepDemo();
    } else {
      const route = ['trashEvolution','restoreEvolution'].includes(m.action) ? '/api/evolution-trash' :
        m.action==='restore' ? '/api/restore' : '/api/change';
      const result = (await registryApi.post(route, request)).data;
      if (!privacyAccepted || user?.userId !== mutationUser || privacySession !== mutationSession || demo) return;
      if (!result || result.revision <= request.revision) throw new Error('No se ha confirmado la revisión del registro.');
      setCensus(result);
      refreshSequence++;
      synced();
    }
    if (editing) editing.inert = false;
    pruneEvolutionDrafts();
    const sameDialog = statisticsDialog && statisticsDialog === $('#modal') && statisticsDialog.open && statisticsBody?.isConnected;
    if (!statisticsDialog || sameDialog) dismissModal();
    if (!statsPage) renderMap();
    else if (!sameDialog) {
      // Back may already have returned to a list while the write was in flight.
      const list = $('#modal[open] #stat-detail');
      if (list) list.refreshAfterSave();
      else loadStatsArchive();
    }
    if (afterSave && (!statisticsDialog || sameDialog)) afterSave();
    // Tasks and transfer actions reopen the dialog. Only leave when the workflow ends.
    if (sameDialog && !statisticsDialog.open) pageNavigation.closeStatisticsCase();
    notifySuccess(savedMessage(m));
    return true;
  } catch (err) {
    if (editing) editing.inert = false;
    if (user?.userId !== mutationUser || privacySession !== mutationSession) return false;
    const conflict = !demo && err?.response?.status === 409;
    const uncertain = !demo && (!err?.response || err.response.status >= 500);
    if (uncertain || conflict) {
      syncProblem = 'Actualiza el mapa antes de repetir la operación.';
      showSync();
    }
    merror(conflict
      ? 'El registro ha cambiado. Revisa lo que has escrito antes de cerrar la ficha. Pulsa Actualizar y comprueba el caso antes de repetir la operación.'
      : uncertain ? 'No se pudo confirmar el cambio. ' + fmtErr(err) + ' Comprueba el registro antes de repetir la operación.'
      : fmtErr(err));
    if (!statsPage && !$('#modal')?.open) renderMap();
    return false;
  } finally {
    if (editing) editing.inert = false;
    pending = false;
  }
}
const opts = (values, selected) =>
  values
    .map(
      ([v, l]) =>
        '<option value="' +
        e(v) +
        '" ' +
        (v === selected ? 'selected' : '') +
        '>' +
        e(l) +
        '</option>'
    )
    .join('');
const smileIcon = '<svg class="notice-smile" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14c1 3 7 3 8 0"/><path d="M8.5 8.5v1m7-1v1"/></svg>';
function cardNotices(c) {
  const badges = [];
  if (c.vigilance) {
    badges.push('<span class="transfer watch-tag"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 21h20L12 3Z"/><path d="M12 9v5m0 3v1"/></svg>Vigilancia especial</span>');
  }
  if (c.transfer && c.transfer !== 'none') {
    badges.push('<span class="transfer transfer-notice">' + transferIcon + e(transferLabel(c.transfer)) + '</span>');
  }
  if (c.dischargeForecast) {
    badges.push('<span class="transfer planning-notice">' + smileIcon + 'Previsión de alta</span>');
  }
  if (zone(c.bed) === 'ui' && c.unitExit) {
    badges.push('<span class="transfer planning-notice">Puede salir a planta</span>');
  }
  return badges.length ? '<div class="bed-notices">' + badges.join('') + '</div>' : '';
}
function planningFields(c) {
  const item = (flag, label) => '<label class="plan-check' + (c[flag] ? ' on' : '') + '">' +
    '<input type="checkbox" name="' + flag + '" ' + (c[flag] ? 'checked' : '') + '>' +
    '<span>' + e(label) +
    (c[flag] && c[flag + 'At'] ? '<small>Desde ' + displayDate(c[flag + 'At']) + '</small>' : '') +
    '</span></label>';
  return '<fieldset class="planning-fields"><legend>Planificación asistencial</legend><div class="planning">' +
    item('dischargeForecast', 'Previsión de alta') +
    (zone(c.bed) === 'ui' ? item('unitExit', 'Posible salida de Unidad de Ictus') : '') +
    '</div></fieldset>';
}
function planningValues(form, c) {
  return {
    dischargeForecast: form.elements.dischargeForecast.checked,
    ...(zone(c.bed) === 'ui' ? { unitExit: form.elements.unitExit.checked } : {}),
  };
}
function planningBadges(c, showDates = false) {
  const flags = [
    ['dischargeForecast', 'Previsión de alta'],
    ...(zone(c.bed) === 'ui' ? [['unitExit', 'Puede salir a planta']] : []),
  ].filter(([flag]) => c[flag] === true);
  return flags.length ? '<div class="planning-badges">' + flags.map(([flag, label]) =>
    '<span class="transfer planning-notice">' + (flag === 'dischargeForecast' ? smileIcon : '') + e(label) +
    (showDates && c[flag + 'At'] ? '<small>Desde ' + displayDate(c[flag + 'At']) + '</small>' : '') +
    '</span>').join('') + '</div>' : '';
}
function vigilanceField(c) {
  return '<label class="plan-check watch-check' + (c.vigilance ? ' on' : '') + '">' +
    '<input type="checkbox" name="vigilance" ' + (c.vigilance ? 'checked' : '') + '>' +
    '<span>Vigilancia especial</span></label>';
}
const canManageNotes = () => !demo && role === 'owner' && user?.noteCustodian === true;
function noteLabel(n) {
  return e(displayDate(n.date)) + ' · ' + e(evolutionTime(n) || 'Hora no registrada') + ' · ' + e(n.actor || 'Profesional');
}
function noteCards(notes) {
  return notes.map((n,index) =>
    '<section class="timeline evolution-note"><div class="evolution-heading"><strong>' + noteLabel(n) +
    '</strong><div class="note-actions"><button type="button" class="copy-evolution" data-copy-evolution="' + index +
    '" aria-label="Copiar texto de esta evolución" title="Copiar texto de esta evolución">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg></button>' +
    (canManageNotes() && n.id ? '<button type="button" class="copy-evolution trash-note" data-trash-note="' + index +
      '" aria-label="Mover esta evolución a la papelera" title="Mover esta evolución a la papelera">' + navigationIcon('trash') + '</button>' : '') +
    '</div></div><p>' + e(n.text) + '</p><span class="copy-note-status sr-only" role="status"></span></section>'
  ).join('');
}
function bindNotes(c,notes,back) {
  $('#modal').querySelectorAll('[data-copy-evolution]').forEach(button => {
    button.onclick = () => copyEvolution(button, notes[Number(button.dataset.copyEvolution)].text);
  });
  if (!canManageNotes()) return;
  $('#modal').querySelectorAll('[data-trash-note]').forEach(button => {
    const note = notes[Number(button.dataset.trashNote)];
    button.onclick = () => askBeforeLeaving(() => confirmNoteChange({
      caseId:c.id,bed:c.bed,note,archived:!!c.dischargedAt
    },false,back));
  });
}
function archivedNotes(c) {
  if (!canManageNotes()) return;
  const notes = orderedEvolutions(c);
  modal('Evoluciones · ' + c.bed, '<div class="clinical">' + noteCards(notes) + '</div>',
    '<button id="back">Volver al resumen</button>');
  $('#back').onclick = () => showSummary([c]);
  bindNotes(c,notes,()=>archivedNotes(c));
}
function confirmNoteChange(entry,restore,back) {
  if (!canManageNotes()) return;
  const {caseId,bed,note,archived,currentBed} = entry;
  const location = archived ? 'Alta archivada · ' : 'Cama ';
  modal(restore ? '¿Recuperar esta evolución?' : '¿Mover esta evolución a la papelera?',
    '<div class="sectioninfo">' + location + e(currentBed || bed) + '</div>' +
    '<section class="timeline evolution-note"><strong>' + noteLabel(note) + '</strong><p>' + e(note.text) + '</p></section>' +
    '<p>' + (restore ? 'La nota volverá al ingreso original con su fecha, hora y autoría.' :
      'Dejará de aparecer en la ficha y en los nuevos resúmenes e informes. Podrás recuperarla desde Opciones → Papelera de evoluciones.') + '</p>',
    '<button id="cancel">Cancelar</button><button id="confirm" class="' + (restore ? 'primary' : 'danger') +
    '">' + (restore ? 'Recuperar evolución' : 'Mover a la papelera') + '</button>');
  $('#cancel').onclick=back;
  $('#confirm').onclick=()=>{
    if (!canManageNotes()) return;
    mutate({action:restore ? 'restoreEvolution' : 'trashEvolution', caseId, noteId:note.id, confirmed:true},()=>{
      reportArchiveCases.delete(caseId);
      const active=Object.values(s.cases).find(c=>c.id===caseId);
      if (active) openCase(active.bed);
      else openArchive();
    });
  };
}
async function openNoteBin(offset=0) {
  if (!canManageNotes()) return;
  modal('Papelera de evoluciones','<p role="status">Cargando evoluciones…</p>');
  const ticket=dialogSequence, epoch=accessEpoch;
  const valid=()=>ticket===dialogSequence && sessionValid(epoch) && canManageNotes();
  try {
    const {items,more}=(await registryApi.get('/api/evolution-trash',{params:{offset}})).data;
    if (!valid()) return;
    modal('Papelera de evoluciones',items.length ? items.map((item,index)=>
      '<section class="bin-item"><div class="bin-heading"><strong>' + e(item.bed) +
      (item.archived ? ' · Alta archivada' : item.currentBed && item.currentBed!==item.bed ? ' → ' + e(item.currentBed) : '') +
      '</strong><small>Eliminada el ' + e(displayDate(madridDay(item.deletedAt))) + ' · ' + e(clockTime(item.deletedAt)) + '</small></div>' +
      '<strong>' + noteLabel(item.note) + '</strong><p>' + e(item.note.text) + '</p>' +
      '<button data-recover-note="' + index + '">Recuperar</button></section>').join('') :
      '<p class="empty">' + (offset ? 'No hay más evoluciones.' : 'La papelera está vacía.') + '</p>',
      (offset ? '<button id="bin-prev">Anterior</button>' : '') + (more ? '<button id="bin-next">Siguiente</button>' : '') +
      '<button id="back">Cerrar</button>');
    $('#back').onclick=close;
    $('#bin-prev')?.addEventListener('click',()=>openNoteBin(Math.max(0,offset-20)));
    $('#bin-next')?.addEventListener('click',()=>openNoteBin(offset+20));
    $('#modal').querySelectorAll('[data-recover-note]').forEach(button=>{
      button.onclick=()=>confirmNoteChange(items[Number(button.dataset.recoverNote)],true,()=>openNoteBin(offset));
    });
  } catch(err) {
    if (valid()) modal('Papelera de evoluciones',alertPanel(fmtErr(err)));
  }
}
function openCase(b) {
  const c = s.cases[b];
  if (!c) {
    editCase(b, null);
    return;
  }
  const notes = orderedEvolutions(c);
  modal(
    b + ' · ' + diagnosisTitle(c.diagnosis),
    '<div class="sectioninfo">' +
      e(c.sex) +
      (c.age !== null ? ' · ' + c.age + ' años' : '') +
      ' · ' +
      cargoName(c.cargo) +
      ' · Ingreso ' +
      displayDate(c.admission) + ' · Estancia: ' + e(stayLabel(c)) +
      '</div>' +
      (c.vigilance ? '<p class="plan-heading">Vigilancia especial' + (c.vigilanceAt ? ' · desde ' + displayDate(c.vigilanceAt) : '') + '</p>' : '') +
      planningBadges(c, true) +
      '<div class="clinical"><h3>Historia</h3><div>' +
      e(c.history || 'No consta') +
      '</div>' + taskPanel(c) + '<h3>Traslado</h3>' +
      transferOverview(c) +
      '<h3>Observaciones</h3><div>' +
      e(c.observations || 'No consta') +
      '</div><h3>Evoluciones</h3>' +
      (notes.length
        ? noteCards(notes)
        : '<p class="muted">Sin evoluciones registradas</p>') +
      '</div>',
    '<button id="edit">Editar ficha</button><button id="move">Mover de cama</button><button id="transferOpen">↗ Traslado</button><button class="primary" id="evolve">＋ Evolución</button>'
  );
  $('#edit').onclick = () => askBeforeLeaving(() => editCase(b, c));
  $('#move').onclick = () => askBeforeLeaving(() => move(b, c));
  $('#transferOpen').onclick = () => askBeforeLeaving(() => transferForm(b));
  $('#evolve').onclick = () => askBeforeLeaving(() => evolve(b, c));
  bindTasks(b,c);
  bindNotes(c,notes,()=>openCase(b));
}
function taskPanel(c) {
  const tasks = caseTasks(c);
  const open = tasks.filter(task => !task.done);
  const completed = tasks.filter(task => task.done);
  const row = task => '<div class="task-row' + (task.done ? ' done' : '') + '"><label>' +
    '<input type="checkbox" data-task="' + e(task.id) + '" ' + (task.done ? 'checked' : '') + '>' +
    '<span>' + e(task.text) + '</span></label>' +
    '<button type="button" class="task-remove" data-remove-task="' + e(task.id) +
    '" aria-label="Quitar pendiente">Quitar</button></div>';
  return '<details id="task-panel" class="task-panel"><summary>Pendientes · ' + open.length + '</summary>' +
    '<div id="task-open-list" class="task-list">' +
    (open.length ? open.map(row).join('') : '<p class="muted">Sin pendientes.</p>') + '</div>' +
    '<form id="task-add-form" class="task-add-form"><label for="task-text">Añadir pendiente</label>' +
    '<div><input id="task-text" maxlength="300" required placeholder="Prueba, valoración o gestión">' +
    '<button type="submit">Añadir</button></div></form>' +
    '<details id="completed-tasks" class="completed-tasks"><summary>Completadas · ' + completed.length + '</summary>' +
    '<div class="task-list">' + (completed.length ? completed.map(row).join('') :
      '<p class="muted">No hay tareas completadas.</p>') + '</div></details></details>';
}
function bindTasks(b,c) {
  const reopen = (completedOpen = $('#completed-tasks').open, text = $('#task-text').value) => {
    const scrollTop = $('.modalbody').scrollTop;
    return () => {
      openCase(b);
      $('#task-panel').open = true;
      $('#task-text').value = text;
      $('#completed-tasks').open = completedOpen;
      $('.modalbody').scrollTop = scrollTop;
    };
  };
  $('#task-add-form').onsubmit=event=>{event.preventDefault();if($('#task-add-form').reportValidity()) mutate({action:'task',taskAction:'add',bed:b,caseId:c.id,text:$('#task-text').value},reopen(undefined,''));};
  $('#modal').querySelectorAll('[data-task]').forEach(input=>{input.onchange=async()=>{
    const original=caseTasks(c).find(t=>t.id===input.dataset.task);input.disabled=true;
    const ok=await mutate({action:'task',taskAction:'toggle',taskId:input.dataset.task,done:input.checked,bed:b,caseId:c.id},reopen(input.checked ? false : $('#completed-tasks').open));
    if(input.isConnected) {input.disabled=false;if(!ok) input.checked=original.done;}
  };});
  $('#modal').querySelectorAll('[data-remove-task]').forEach(button=>{button.onclick=()=>{
    confirmAction({title:'Quitar pendiente', message:'El pendiente se eliminará de la lista del paciente.', accept:'Quitar pendiente'},
      () => mutate({action:'task',taskAction:'remove',taskId:button.dataset.removeTask,bed:b,caseId:c.id},reopen()));
  };});
}
const copyResetTimers = new WeakMap();
async function copyEvolution(button, text) {
  try {
    await navigator.clipboard.writeText(text);
    if (!button.isConnected) return;
    if ($('#modal-error').dataset.source === 'clipboard') $('#modal-error').textContent = '';
    clearTimeout(copyResetTimers.get(button));
    button.classList.add('copied');
    button.setAttribute('aria-label', 'Texto de evolución copiado');
    button.setAttribute('title', 'Texto copiado');
    const feedback = button.closest('.evolution-note')?.querySelector('.copy-note-status');
    if (feedback) feedback.textContent = 'Texto de evolución copiado';
    copyResetTimers.set(button, setTimeout(() => {
      button.classList.remove('copied');
      button.setAttribute('aria-label', 'Copiar texto de esta evolución');
      button.setAttribute('title', 'Copiar texto de esta evolución');
      if (feedback) feedback.textContent = '';
      copyResetTimers.delete(button);
    }, 5000));
  } catch {
    if (!button.isConnected) return;
    merror('No se pudo copiar. Selecciona el texto de la evolución y utiliza Copiar.');
    $('#modal-error').dataset.source = 'clipboard';
  }
}
function editCase(b, c) {
  const v = c || {
    sex: 'No indicado',
    age: null,
    diagnosis: '',
    cargo: zone(b) === 'ui' ? 'ictus' : 'general',
    admission: date(),
    history: '',
    focus: '',
    observations: '',
  };
  modal(
    (c ? 'Editar ficha' : 'Añadir paciente') + ' · ' + b,
    '<form id="caseform"><div class="fields"><label>Sexo<select name="sex">' +
      opts(
        [
          ['No indicado', 'No indicado'],
          ['Varón', 'Varón'],
          ['Mujer', 'Mujer'],
        ],
        v.sex
      ) +
      '</select></label><label>Edad<input type="number" min="0" max="120" name="age" value="' +
      e(v.age) +
      '"></label><label>Fecha de ingreso<input type="date" name="admission" value="' +
      e(v.admission) +
      '" ' +
      (c ? 'readonly' : '') +
      ' required></label><label>Cargo<select name="cargo" ' +
      (zone(b) === 'ui' ? 'disabled' : '') +
      '>' +
      opts(
        [
          ['ictus', 'Ictus'],
          ['general', 'Neurología General'],
        ],
        v.cargo
      ) +
      '</select></label></div><label>Diagnóstico<input name="diagnosis" class="diagnosis-input" required maxlength="180" value="' +
      e(diagnosisTitle(v.diagnosis)) +
      '" placeholder="Diagnóstico principal"></label><label>Historia clínica<textarea name="history" rows="5">' +
      e(v.history) +
      '</textarea></label><label>Observaciones (no se incluyen en el resumen)<textarea name="observations" rows="2">' +
      e(v.observations) +
      '</textarea></label>' + (c ? vigilanceField(c) + planningFields(c) : '') +
      '</form>',
    '<button id="cancel">Cancelar</button><button class="primary" id="save">Guardar ficha</button>'
  );
  $('#cancel').onclick = close;
  $('#save').onclick = () => {
    const f = $('#caseform');
    if (!f.reportValidity()) return;
    const data = Object.fromEntries(new FormData(f));
    if (c) Object.assign(data, planningValues(f, c), { vigilance: f.elements.vigilance.checked });
    mutate({ action: c ? 'edit' : 'admit', bed: b, caseId: c?.id, case: data });
  };
}
function stayLabel(c) {
  const days = stayDays(c.admission);
  return days === null ? 'No consta' : days + (days === 1 ? ' día' : ' días');
}
function transferDelayCompact(c) {
  const delays = transferDelays(c);
  if (!delays.length) return '';
  return '<small class="transfer-delay">' + delays.map(d => d.days + ' d desde ' + e(d.label.toLowerCase())).join(' · ') + '</small>';
}
function transferDelayPanel(c) {
  const delays = transferDelays(c);
  if (!delays.length) return '';
  return '<div class="delay-panel">' +
    infoHeading('delay-help', 'Demora del traslado', 'Los días naturales se cuentan desde la fecha de cada hito de la solicitud vigente.', 'h4') +
    '<div class="delay-items">' +
    delays.map(d => '<div><small>Desde ' + e(d.label.toLowerCase()) + '</small><strong>' +
      d.days + (d.days === 1 ? ' día' : ' días') + '</strong><small>' + displayDate(d.date) + '</small></div>').join('') +
    '</div></div>';
}
function latestTransferDate(c) {
  const events = transferCycle(c);
  const event = [...events].reverse().find(item => item.stage === c.transfer);
  return event ? displayDate(event.date) : 'Fecha no registrada';
}
function transferOverview(c) {
  if (!c.transfer || c.transfer === 'none') return '<p class="muted">Sin traslado registrado.</p>';
  const dates = eventDates(c);
  return '<div class="transfer-overview"><div><strong>' +
    e(transferLabel(c.transfer)) + '</strong> · ' + e(latestTransferDate(c)) +
    '</div><p>' + e(c.destination || 'Destino no indicado') + '</p>' +
    '<ul class="milestone-compact">' +
    [...transferStages, ['declined', transferLabel('declined')]].filter(([key]) => dates[key]).map(([key, label]) =>
      '<li>' + e(label) + '<strong>' + displayDate(dates[key]) + '</strong></li>'
    ).join('') + '</ul>' + transferDelayPanel(c) + '</div>';
}
function transferForm(b) {
  const c = s.cases[b];
  if (!c) return;
  const destination = destinationSelection(c);
  const dates = eventDates(c);
  const active = c.transfer || 'none';
  const actions = transferStages.map(([key, label], index) => {
    const current = active === key;
    const labelDate = dates[key] ? displayDate(dates[key]) :
      current ? 'Fecha no registrada' : 'Sin registrar';
    return '<div class="transfer-step ' + (dates[key] ? 'recorded' : '') + (current ? ' current' : '') + '">' +
      '<span class="step-icon" aria-hidden="true">' + (dates[key] ? '✓' : ['↗', '✓', '→'][index]) + '</span>' +
      '<div class="step-info"><strong>' + e(label) + '</strong><small>' + labelDate + '</small></div>' +
      '<button data-stage="' + key + '" class="' + (current ? '' : 'primary') +
      '" aria-label="' + e((current && dates[key] ? 'Registrado: ' : 'Registrar: ') + label) + '"' +
      (current && dates[key] ? ' disabled' : '') + '>' +
      (current && dates[key] ? 'Registrado' : 'Registrar') + '</button></div>';
  }).join('');
  const history = (c.transferEvents || []).slice().reverse().map(event =>
    '<div class="transfer-history-item"><strong>' + displayDate(event.date) + ' · ' +
    e(event.stage === 'destination' ? 'Cambio de destino' : transferLabel(event.stage)) +
    '</strong>' + (event.destination ? '<small>' + e(event.destination) + '</small>' : '') +
    '<small>' + e(event.actor || '') + '</small></div>').join('');
  modal('Traslado · ' + b,
    '<div class="transfer-header"><h3>' + e(diagnosisTitle(c.diagnosis)) + '</h3>' +
    '<span class="transfer-state">' + e(transferLabel(active)) + '</span></div>' +
    '<form id="transfer-form"><label>Destino del traslado<select name="destinationCode" id="transfer-destination">' +
    opts(transferDestinations, destination.code) + '</select></label>' +
    '<label id="other-destination" ' + (destination.code === 'other' ? '' : 'hidden') +
    '>Especificar otro destino<input id="other-destination-input" maxlength="180" value="' +
    e(destination.other) + '" placeholder="Hospital, unidad o centro"></label></form>' +
    '<div class="transfer-heading">' + infoHeading('transfer-help', 'Solicitud y gestión del traslado',
      '«Pendiente de gestión» indica que el destino ha aceptado el traslado. «Pendiente de traslado» indica que ya está aceptado y gestionado.') + '</div>' +
    '<p class="muted transfer-hint">Cada hito se guarda con la fecha de hoy (' + displayDate(date()) + ').</p>' +
    '<div class="transfer-steps">' + actions + '</div>' + transferDelayPanel(c) +
    (active !== 'none' ? '<div class="transfer-secondary"><button id="save-destination">Guardar cambio de destino</button>' +
      (active === 'declined' && dates.declined
        ? '<span class="transfer-state">' + e(transferLabel('declined')) + ' · ' + displayDate(dates.declined) + '</span>'
        : '<button id="decline-transfer" class="danger">' + e(transferLabel('declined')) + '</button>') +
      '</div>' : '') +
    (history ? '<details class="transfer-log"><summary>Historial de traslado</summary>' + history + '</details>' : '') +
    '<p class="muted transfer-hint">Gestionar el traslado no libera la cama. El alta se registra por separado.</p>',
    '<button id="back-patient">Volver a la ficha</button>');
  $('#transfer-form').onsubmit = event => event.preventDefault();
  const sel = $('#transfer-destination');
  const other = $('#other-destination-input');
  const syncOther = () => {
    const required = sel.value === 'other';
    $('#other-destination').hidden = !required;
    other.required = required;
  };
  sel.onchange = syncOther;
  syncOther();
  const save = stage => {
    if (!$('#transfer-form').reportValidity()) return;
    const record = () => mutate({
      action: 'transfer',
      bed: b,
      caseId: c.id,
      stage,
      destinationCode: sel.value,
      destinationOther: other.value,
    }, () => transferForm(b));
    if (stage === 'declined') confirmAction({title:'Registrar denegación',
      message:'Se registrará que el servicio o centro de destino ha denegado el traslado.', accept:'Registrar denegación'}, record);
    else record();
  };
  $('#modal').querySelectorAll('[data-stage]').forEach(button => {
    button.onclick = () => save(button.dataset.stage);
  });
  $('#save-destination')?.addEventListener('click', () => save('destination'));
  $('#decline-transfer')?.addEventListener('click', () => save('declined'));
  $('#back-patient').onclick = () => askBeforeLeaving(() => openCase(b));
}
function evolve(b, c) {
  modal(
    'Nueva evolución · ' + b,
    '<form id="eform"><label>Fecha<input type="date" name="date" value="' +
      date() +
      '" required></label><label>Evolución<textarea rows="8" name="text" maxlength="8000" required placeholder="Hallazgos, evolución y plan"></textarea></label>' +
      vigilanceField(c) + planningFields(c) +
      '</form>',
    '<button id="draft-discard">Descartar borrador</button><button class="primary" id="esave">Guardar evolución</button>',
    'El borrador se conserva en esta pestaña durante la sesión. Al guardar la evolución, se publica en el registro con la hora de Madrid en formato de 24 horas (HH:MM).'
  );
  const scope=draftScope(),draft=evolutionDrafts.get(scope,c.id),form=$('#eform');
  let confirmTeam = null;
  const initial={date:date(),text:'',vigilance:c.vigilance===true,dischargeForecast:c.dischargeForecast===true,unitExit:c.unitExit===true,baseUpdatedAt:c.updatedAt || null};
  if(!form.elements.unitExit) delete initial.unitExit;
  const keys = ['vigilance','dischargeForecast','unitExit'].filter(key => form.elements[key]);
  initial.baseFlags = Object.fromEntries(keys.map(key => [key,initial[key]]));
  if (draft) {
    form.elements.date.value=draft.date;
    form.elements.text.value=draft.text;
    // Three-way merge for independent boolean flags. A newer task isn't a planning change.
    const teamChanges = [];
    for (const key of keys) {
      if (typeof draft[key] !== 'boolean') continue;
      const unchanged = draft.baseFlags ? draft.baseFlags[key] === initial[key]
        : draft.baseUpdatedAt === initial.baseUpdatedAt;
      if (unchanged) form.elements[key].checked=draft[key];
      else if (draft[key] !== initial[key]) teamChanges.push({
        vigilance:'Vigilancia especial', dischargeForecast:'Previsión de alta', unitExit:'Posible salida de la unidad'
      }[key]);
    }
    const feedback=document.createElement('p');feedback.id='draft-status';feedback.dataset.feedback='info';feedback.setAttribute('role','status');form.prepend(feedback);
    feedback.textContent='Borrador recuperado. Revisa el texto y las marcas antes de guardar.';
    if (teamChanges.length) {
      feedback.textContent+=' Se mantienen las marcas actuales del registro en ' + teamChanges.join(', ') + '.';
      const review = document.createElement('label');
      review.className = 'plan-check';
      review.innerHTML = '<input type="checkbox" required><span>He comprobado las marcas del equipo.</span>';
      feedback.after(review);
      confirmTeam = review.querySelector('input');
    }
  }
  const fields=()=>({date:form.elements.date.value,text:form.elements.text.value,vigilance:form.elements.vigilance.checked,...planningValues(form,c),baseUpdatedAt:c.updatedAt || null,baseFlags:initial.baseFlags});
  const capture=()=>{
    if(!form.isConnected) return;
    const value=fields();
    // Closing before reviewing must not accidentally acknowledge a conflict.
    if (confirmTeam && !confirmTeam.checked) {
      evolutionDrafts.set(scope,c.id,{...draft,text:value.text,date:value.date});
      return;
    }
    if(JSON.stringify(value)===JSON.stringify(initial)) evolutionDrafts.remove(scope,c.id);
    else evolutionDrafts.set(scope,c.id,value);
  };
  evolutionDraftContext={capture, changed: () => JSON.stringify(fields()) !== JSON.stringify(initial)};
  form.addEventListener('input',capture);form.addEventListener('change',capture);
  $('#draft-discard').onclick = () => confirmAction({
    title:'Descartar borrador', message:'Se perderán el texto de la evolución y las marcas que no hayas guardado.',
    accept:'Descartar borrador'
  }, () => {
    evolutionDraftContext=null;evolutionDrafts.remove(scope,c.id);evolve(b,s.cases[b]);
    notifySuccess('Borrador descartado.');
  });
  $('#esave').onclick = () => {
    const f = $('#eform');
    if (f.reportValidity())
      mutate({
        action: 'evolve',
        bed: b,
        caseId: c.id,
        ...Object.fromEntries(new FormData(f)),
        vigilance: f.elements.vigilance.checked,
        ...planningValues(f, c),
      },()=>{evolutionDraftContext=null;evolutionDrafts.remove(scope,c.id);});
  };
}
function move(b, c) {
  const available = allBeds(s).filter(x => !s.cases[x]);
  modal(
    'Traslado interno · ' + b,
    '<label>Cama de destino<select id="target"' + (available.length ? '' : ' disabled') + '>' +
      (available.length
        ? opts(available.map(x => [x, x]), '')
        : '<option value="">No hay camas libres</option>') +
      '</select></label>' +
      '<details class="move-new-bed"' + (available.length ? '' : ' open') + '>' +
      '<summary>＋ Crear una cama nueva</summary>' +
      '<form id="move-create-form"><label>Código de la nueva cama' +
      '<input id="move-new-code" required maxlength="24" autocomplete="off" placeholder="B333.B o UCRI1"></label>' +
      '<button class="primary" type="submit">Crear cama y mover paciente</button></form></details>',
    '<button id="moveCancel">Cancelar</button>' +
    '<button class="primary" id="moveYes"' + (available.length ? '' : ' disabled') +
    '>Confirmar cambio de cama</button>',
    'El cambio conserva la fecha de ingreso, la historia y las evoluciones del paciente. No se contabiliza un nuevo ingreso. Si creas una cama, se añade al mapa y se mueve al paciente en la misma operación.'
  );
  $('#moveCancel').onclick = close;
  $('#moveYes').onclick = () =>
    mutate({
      action: 'move',
      bed: b,
      caseId: c.id,
      target: $('#target').value,
    });
  $('#move-create-form').onsubmit = ev => {
    ev.preventDefault();
    const dest = bedCode($('#move-new-code').value);
    if (!validBed(dest)) return merror('Código de cama de destino no válido.');
    if (allBeds(s).includes(dest))
      return merror('La cama ya existe. Selecciónala en el listado si está libre.');
    if (s.extra.length >= 100) return merror('Límite de camas adicionales.');
    mutate({ action: 'move', bed: b, caseId: c.id, target: dest, createTarget: true },
      () => openCase(dest));
  };
}
function discharge(b) {
  const c = s.cases[b];
  if (!c) return;
  modal(
    'Dar de alta · ' + b,
    '<p>Se liberará la cama y se conservará la ficha completa en el archivo del servicio.</p><strong>' +
      e(diagnosisTitle(c.diagnosis)) +
      '</strong>',
    '<button id="cancel">Cancelar</button><button id="confirm" class="danger">Confirmar alta</button>'
  );
  $('#cancel').onclick = close;
  $('#confirm').onclick = () =>
    mutate({ action: 'discharge', bed: b, caseId: c.id });
}
function removeBed(b) {
  modal(
    'Eliminar cama · ' + b,
    '<p>Se retirará del mapa general una cama adicional vacía.</p>',
    '<button id="cancel">Cancelar</button><button class="danger" id="confirm">Eliminar cama</button>'
  );
  $('#cancel').onclick = close;
  $('#confirm').onclick = () => mutate({ action: 'removeBed', bed: b });
}
function addBed() {
  modal(
    'Añadir cama',
    '<label>Código de cama<input id="newbed" placeholder="B333.B o UCRI1"></label>',
    '<button class="primary" id="confirm">Crear cama</button>',
    'El código determina la ubicación de la cama. Para cuidados intermedios o recuperación, escribe UCRI, UCA o URPA seguido del número de cama, por ejemplo UCRI1.'
  );
  $('#confirm').onclick = () =>
    mutate({ action: 'addBed', bed: bedCode($('#newbed').value) });
}
function choose() {
  const cases = allBeds(s).map(b => s.cases[b]).filter(c => c && (cargo === 'all' || c.cargo === cargo));
  const shown = new Set(cases.map(c => c.id));
  modal(
    'Seleccionar mis pacientes',
    cases.length ? '<div class="checkboxgrid">' + cases.map(c =>
      '<label class="check"><input type="checkbox" value="' + e(c.id) + '" ' +
      (selected.includes(c.id) ? 'checked' : '') + '> ' + e(c.bed) + ' · ' +
      e(diagnosisTitle(c.diagnosis)) + '</label>'
    ).join('') + '</div>' : '<p>No hay pacientes ingresados con el cargo seleccionado.</p>',
    cases.length ? '<button class="primary" id="save">Guardar selección</button>' : '',
    'La selección solo afecta a tu cuenta. Cada paciente sigue en tu lista aunque cambie de cama y sale de ella al recibir el alta.'
  );
  if (!cases.length) return;
  const save = $('#save');
  save.onclick = async () => {
    const next = [
      ...selected.filter(id => !shown.has(id)),
      ...Array.from($('#modal').querySelectorAll('input:checked'), input => input.value),
    ];
    const session = privacySession, actor = user?.userId, local = demo;
    save.disabled = true;
    const editor = $('#modal-content');
    editor.inert = true;
    try {
      if (!demo) await registryApi.put('/api/preferences', { caseIds: next });
      if (privacySession !== session || user?.userId !== actor || local !== demo) return;
      selected = next;
      if (demo) keepDemo();
      mode = next.length ? 'mine' : 'all';
      if (save.isConnected) {
        dismissModal();
        notifySuccess('Selección guardada.');
      }
      if (!statsPage) renderMap();
    } catch (err) {
      save.disabled = false;
      if (save.isConnected) merror(err);
    } finally { editor.inert = false; }
  };
}
async function clearSelectedPatients() {
  const button = $('#clearSelection');
  if (!selected.length || button.disabled) return;
  button.disabled = true;
  const chooser = $('#selectBeds');
  chooser.disabled = true;
  const clearingUser = user?.userId, clearingSession = privacySession, clearingDemo = demo;
  try {
    if (!demo) await registryApi.put('/api/preferences', { caseIds: [] });
    if (user?.userId !== clearingUser || privacySession !== clearingSession || demo !== clearingDemo) return;
    selected = [];
    mode = 'all';
    if (demo) keepDemo();
    renderMap();
    showSync();
    notifySuccess('Selección borrada.');
  } catch (err) {
    if (button.isConnected) status('No se pudo borrar la selección. ' + fmtErr(err), true);
  } finally {
    if (button.isConnected) button.disabled = selected.length === 0;
    if (chooser.isConnected) chooser.disabled = false;
  }
}
function resetMenu() {
  if (demo || role !== 'owner') return;
  modal('Administrar registro · Solo propietario',
    '<div class="reset-options">' +
    '<button id="resetAdmissions" class="reset-option"><strong>Borrar todos los datos de ingresos</strong><small>Elimina casos activos, altas archivadas, papelera y estadísticas. Conserva todas las camas.</small></button>' +
    '<button id="resetMap" class="reset-option"><strong>Restablecer mapa completo</strong><small>Elimina los mismos datos y las camas adicionales. Conserva las camas fijas del servicio.</small></button></div>' +
    '<p class="reset-warning">Estas operaciones afectan al registro compartido de todo el equipo.</p>',
    '<button id="cancelReset">Cancelar</button>');
  $('#resetAdmissions').onclick = () => confirmReset('admissions');
  $('#resetMap').onclick = () => confirmReset('map');
  $('#cancelReset').onclick = close;
}
function confirmReset(mode) {
  if (demo || role !== 'owner') return;
  const map = mode === 'map';
  modal(map ? 'Restablecer mapa completo' : 'Borrar datos de ingresos',
    '<p class="reset-warning">Se eliminarán los casos activos, las altas archivadas, la papelera de evoluciones y las estadísticas de ingresos.' +
    (map ? ' También desaparecerán las camas adicionales; las camas fijas se conservarán.' : ' Se conservará el mapa de camas.') +
    ' Esta acción no se puede deshacer desde la aplicación.</p>' +
    '<p>Para confirmar, escribe <strong>BORRAR</strong>.</p>' +
    '<label>Confirmación<input id="resetPhrase" autocomplete="off" placeholder="BORRAR"></label>',
    '<button id="resetBack">Volver</button><button class="danger" id="resetCommit" disabled>Confirmar borrado</button>');
  $('#resetBack').onclick = resetMenu;
  $('#resetPhrase').oninput = () => { $('#resetCommit').disabled = $('#resetPhrase').value !== 'BORRAR'; };
  $('#resetCommit').onclick = async () => {
    if (pending || $('#resetPhrase').value !== 'BORRAR') return;
    pending = true;
    $('#resetCommit').disabled = true;
    try {
      setCensus((await registryApi.post('/api/reset/begin', {
        revision: s.revision, requestId: crypto.randomUUID(), mode, confirmation: 'BORRAR',
      })).data);
      close();
      draw();
    } catch (err) {
      merror(fmtErr(err) + ' Actualiza el mapa antes de volver a intentarlo.');
      if ($('#resetCommit')) $('#resetCommit').disabled = false;
      return;
    } finally { pending = false; }
    await continueReset();
  };
}
async function continueReset() {
  if (demo || role !== 'owner' || !s.resetJob || pending) return;
  pending = true;
  if ($('#resumeReset')) $('#resumeReset').disabled = true;
  try {
    // Bounded batches. If interrupted, the same owner can resume without repeating the reset.
    for (let i = 0; i < 20 && s.resetJob; i++) {
      status('Eliminando ' + (s.resetJob.phase === 'archive' ? 'archivo' : 'estadísticas') + '…');
      setCensus((await registryApi.post('/api/reset/step', {
        revision: s.revision, requestId: s.resetJob.id,
      })).data);
    }
    cursor = null;
    draw();
    if (s.resetJob) status('Limpieza pendiente. Pulsa Continuar limpieza.', true);
    else notifySuccess('Registro limpiado.');
  } catch (err) {
    status('Limpieza pendiente. Actualiza el estado antes de continuar. ' + fmtErr(err), true);
    if ($('#resumeReset')) $('#resumeReset').disabled = false;
  } finally { pending = false; }
}
let documentOperations = 0;
let summaryJob = null;
let statsReportActions = null;
const printerIcon = icon('<path d="M6 9V3h12v6M6 17H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M6 14h12v7H6zM18 12h1"/>');
const downloadIcon = icon('<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>');
function documentMenu(prefix = 'report') {
  return `<details class="secondary-menu document-menu" id="${prefix}-document">
    <summary>${reportIcon}<span>Documento</span></summary>
    <div class="secondary-menu-panel" role="group" aria-label="Acciones del documento">
      ${prefix === 'stats' ? `<div class="stats-document-types" role="radiogroup" aria-label="Tipo de informe">
        <label><input type="radio" name="stats-report" value="statistics" checked>Estadísticas</label>
        <label><input type="radio" name="stats-report" value="daily">Informe diario</label>
      </div>` : ''}
      <button type="button" id="${prefix}-print" disabled>${printerIcon}<span>Imprimir</span></button>
      <button type="button" id="${prefix}-download" disabled>${downloadIcon}<span>Descargar PDF</span></button>
    </div>
  </details>`;
}
function reportStatusPanel() {
  return '<p id="report-status" class="report-status" role="status" aria-live="polite" tabindex="-1"></p>';
}
function bindReportActions(selection, options = {}) {
  const prefix = options.prefix || 'report';
  const reportStatus = $('#' + prefix + '-status');
  const printButton = $('#' + prefix + '-print');
  const printLabel = printButton.querySelector('span');
  const buttons = [printButton, $('#' + prefix + '-download')];
  const summaryReport = ['summary', 'brief'].includes(selection.kind);
  const trigger = $('#' + prefix + '-document > summary');
  const preparing = value => {
    trigger.setAttribute('aria-busy', String(value));
    trigger.querySelector('span').setAttribute('aria-live', 'polite');
    trigger.querySelector('span').textContent = value ? 'Preparando…' : 'Documento';
    if (value) trigger.setAttribute('aria-label', 'Preparando el PDF del resumen');
    else trigger.removeAttribute('aria-label');
  };
  const bindingUser = user?.userId, bindingSession = privacySession;
  const available = options.available || (() => true);
  const active = options.active || (() => $('#modal')?.open);
  const context = options.context || (() => String(s.revision));
  let busy = false, retryAt = 0, cachedPdf = null, cachedFile = null, cachedContext = null;
  const reveal = () => reportStatus.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
  const ready = key => cachedFile && cachedPdf && cachedContext === key;
  let lastContext = context();
  const label = () => {
    const key = context();
    if (key !== lastContext) {
      cachedPdf = null; cachedFile = null; cachedContext = null;
      reportStatus.textContent = '';
      lastContext = key;
    }
    printLabel.textContent = busy ? 'Preparando…' : 'Imprimir';
    buttons.forEach(button => { button.disabled = busy || !available() || !ready(key); });
  };
  const generate = async delivery => {
    if (busy || Date.now() < retryAt || !available()) return;
    const requestContext = context();
    const readyAtClick = ready(requestContext);
    busy = true;
    documentOperations++;
    buttons.forEach(button => { button.disabled = true; });
    const requester = user?.userId, session = privacySession;
    const current = () => reportStatus.isConnected && active() && available() && context() === requestContext &&
      user?.userId === requester && requester === bindingUser && (demo || privacyAccepted) &&
      privacySession === session && session === bindingSession;
    feedback(reportStatus, 'info', delivery === 'prepare' ? (prefix === 'stats' ? 'Preparando documento…' : '') : 'Preparando salida…');
    printLabel.textContent = readyAtClick || summaryReport ? 'Imprimir' : 'Preparando…';
    if (delivery !== 'prepare') reveal();
    let deadline, job;
    try {
      if (!current()) return;
      if (!readyAtClick) {
        cachedPdf = null; cachedFile = null; cachedContext = null;
        const selected = typeof selection === 'function' ? selection() : selection;
        const byId = new Map(Object.values(s.cases).map(c => [c.id, c]));
        const cs = selected.caseIds?.map(id => byId.get(id) || reportArchiveCases.get(id)).filter(Boolean) || [];
        if (summaryReport && cs.length !== selected.caseIds.length)
          throw new Error('Algún caso ha cambiado. Abre otra vez el resumen.');
        if (summaryReport) {
          job = new AbortController();
          summaryJob = job;
          preparing(true);
        }
        const pdf = selected.kind === 'manual'
          ? loadManualPdf().then(blob => ({blob,filename:'Manual_Pase_de_Planta.pdf'}))
          : generateReportPdf(selected, s, cs, demo, job?.signal);
        const result = await Promise.race([pdf,
          new Promise((resolve, reject) => { deadline = setTimeout(() => reject(new Error('La preparación está tardando demasiado. Vuelve a intentarlo.')), 40000); })]);
        clearTimeout(deadline);
        if (!current()) return;
        cachedFile = { blob: result.blob, filename: result.filename };
        cachedPdf = { id: crypto.randomUUID(), filename: result.filename,
          expiresAt: new Date(Date.now() + 300000).toISOString(), warnings: [] };
        cachedContext = requestContext;
      }
      if (!current()) return;
      if (!ready(requestContext)) throw new Error('El PDF ha caducado durante la preparación. Vuelve a intentarlo.');
      if (delivery === 'prepare') {
        reportStatus.textContent = '';
      } else if (delivery === 'download' || delivery === 'direct') {
        const saved = await downloadPdfFile(cachedFile.blob, cachedFile.filename, {direct: delivery === 'direct'});
        if (!current()) return;
        if (saved === 'cancelled') feedback(reportStatus, 'info', 'Guardado cancelado.', 4000);
        else feedback(reportStatus, 'success', saved === 'saved' ? 'PDF guardado.' : 'Descarga del PDF iniciada.', 4000);
      } else if (desktopDocuments()) {
        reportStatus.textContent = 'Abriendo el cuadro de impresión…';
        await printPdfFile(cachedFile.blob);
        if (current()) feedback(reportStatus, 'success', 'Se ha solicitado la impresión.', 4000);
      } else {
        // No await or network operation precedes this call on a ready-button tap.
        const result = await sharePdfForPrinting(cachedFile.blob, cachedFile.filename);
        if (!current()) return;
        if (result === 'cancelled') feedback(reportStatus, 'info', 'Impresión cancelada.', 4000);
        else if (result === 'unsupported') feedback(reportStatus, 'error',
          'No se pudo abrir la impresión. Descarga el PDF y utiliza la opción Imprimir de Android.');
        else feedback(reportStatus, 'info', 'Documento enviado al sistema. Elige Imprimir en Android.');
      }
      if (current() && cachedPdf.warnings?.length) reportStatus.append(' Revisa el formato antes de utilizarlo.');
      if (delivery !== 'prepare') reveal();
    } catch (failure) {
      if (!current() || job?.signal.aborted) return;
      if (!ready(requestContext)) { cachedPdf = null; cachedFile = null; cachedContext = null; }
      const wait = Number(failure?.response?.data?.retryAfterSeconds);
      if (delivery === 'download' && failure?.code === 'PICKER_UNAVAILABLE') {
        const direct = document.createElement('button');
        direct.type = 'button';
        direct.className = 'document-direct';
        direct.innerHTML = downloadIcon + 'Descarga directa';
        direct.onclick = () => { if (current()) void generate('direct'); };
        feedback(reportStatus, 'error', fmtErr(failure) + ' ');
        reportStatus.append(direct);
        reveal();
        return;
      }
      if (wait > 0) {
        const delay = Math.min(wait, 86400) * 1000;
        retryAt = Date.now() + delay;
        setTimeout(() => { if (current() && !busy) buttons.forEach(button => { button.disabled = false; }); }, delay);
      }
      feedback(reportStatus, 'error', fmtErr(failure) + (wait > 0 ? ' Vuelve a intentarlo en ' + Math.ceil(wait) + ' segundos.' : ''));
      if ((summaryReport || prefix === 'manual') && !ready(requestContext) && !(wait > 0)) {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Reintentar';
        retry.onclick = () => generate('prepare');
        reportStatus.append(' ', retry);
      }
      reveal();
    } finally {
      clearTimeout(deadline);
      if (job) {
        if (summaryJob === job) summaryJob = null;
        job.abort();
        preparing(false);
      }
      busy = false;
      documentOperations = Math.max(0, documentOperations - 1);
      if (current()) {
        label();
      } else if (reportStatus.isConnected && active() && available() && context() !== requestContext) refresh();
    }
  };
  buttons[0].onclick = () => generate('print');
  buttons[1].onclick = () => generate('download');
  const refresh = () => { label(); if (available() && active() && !busy && !ready(context())) void generate('prepare'); };
  refresh();
  return { refresh };
}

const reportArchiveCases = new Map();
function showAllSummary(layout='full', scope=selected.length || mode === 'mine' ? 'selected' : 'all') {
  const choices = [['all','Todas las camas'], ['visible','Pacientes visibles']];
  if (selected.length || mode === 'mine') choices.unshift(['selected','Mis pacientes']);
  const cs = scope === 'visible'
    ? visibleBeds().map(b => s.cases[b]).filter(Boolean)
    : Object.values(s.cases).filter(c => scope !== 'selected' || selected.includes(c.id));
  const notice = {
    all: '<strong>Todas las camas del servicio.</strong> Se incluyen todos los casos activos',
    selected: '<strong>Mis pacientes.</strong>',
    visible: '<strong>Pacientes visibles.</strong> Según los filtros y la búsqueda del mapa',
  }[scope];
  showSummary(cs, layout, { scope, choices, notice });
}
function showSummary(cs, layout='full', collection=null) {
  for (const c of cs.filter(Boolean)) reportArchiveCases.set(c.id, c);
  const empty = !cs.some(Boolean);
  const emptyVisible = collection?.scope === 'visible' && empty;
  const text = cs
    .filter(Boolean)
    .map(layout==='brief' ? briefSummary : summary)
    .join('\n\n══════════════════════════\n\n');
  modal(
    layout==='brief' ? 'Pase breve' : 'Resumen clínico',
    '<div class="summary-controls">' +
    (collection || cs.length>1 ? '<label class="summary-layout">Formato<select id="summary-layout">'+opts([['full','Resumen completo'],['brief','Pase breve']],layout)+'</select></label>' : '') +
    (collection ? '<label class="summary-layout">Incluir<select id="summary-scope">'+opts(collection.choices,collection.scope)+'</select></label>' : '') + '</div>' +
    (collection ? '<p class="summary-scope-notice" id="summary-scope-notice" role="status">' +
      collection.notice +
      ' · ' + cs.length + (cs.length===1 ? ' paciente.' : ' pacientes.') + '</p>' : '') +
    reportStatusPanel() + '<pre id="summary">' + e(emptyVisible
      ? 'No hay pacientes visibles. Revisa los filtros o la búsqueda del mapa.'
      : text || 'No hay pacientes en este resumen.') + '</pre>',
    empty ? '' : (canManageNotes() && cs.length===1 && cs[0]?.dischargedAt && cs[0].evolutions?.length ?
      '<button id="archived-notes">Evoluciones</button>' : '') + '<button id="copy">Copiar texto</button>' + documentMenu()
  );
  $('#archived-notes')?.addEventListener('click',()=>archivedNotes(cs[0]));
  $('#summary-layout')?.addEventListener('change',event=>collection ? showAllSummary(event.target.value,collection.scope) : showSummary(cs,event.target.value));
  $('#summary-scope')?.addEventListener('change',event=>showAllSummary(layout,event.target.value));
  if (empty) return;
  bindReportActions({
    kind: layout==='brief' ? 'brief' : 'summary',
    scope: collection?.scope,
    caseIds: cs.filter(Boolean).map(c => c.id),
  });
  const copy = $('#copy');
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      if (!copy.isConnected) return;
      copy.textContent = 'Copiado';
      $('#modal-error').textContent = '';
      clearTimeout(copyResetTimers.get(copy));
      copyResetTimers.set(copy, setTimeout(() => { copy.textContent = 'Copiar texto'; }, 5000));
    } catch {
      if (copy.isConnected) merror('No se pudo copiar. Selecciona el texto y utiliza Copiar.');
    }
  };
}
async function openArchive(next = false) {
  const epoch = accessEpoch, local = demo, ticket = ++dialogSequence;
  const valid = () => ticket === dialogSequence && epoch === accessEpoch && (local ? demo : sessionValid(epoch));
  try {
    let rows;
    if (demo) rows = archive;
    else {
      const r = (
        await registryApi.get('/api/archive', {
          params: next && cursor ? { cursor } : {},
        })
      ).data;
      if (!valid()) return;
      rows = r.items;
      cursor = r.nextToken || null;
    }
    modal(
      'Archivo de altas',
      (rows.length
          ? rows
              .map(
                (r, i) =>
                  '<div class="archiverow"><div><strong>' +
                  e(r.bed) +
                  ' · ' +
                  e(diagnosisTitle(r.diagnosis)) +
                  '</strong><small>Alta ' +
                  displayDate(madridDay(r.dischargedAt)) +
                  '</small></div><button data-archive="' +
                  i +
                  '">Resumen</button><button data-restore="' + i + '">Recuperar alta</button></div>'
              )
              .join('')
          : '<p class="empty">No hay altas archivadas.</p>'),
      (!demo && cursor ? '<button id="next">Página siguiente</button>' : '') +
        '<button id="back">Cerrar</button>',
      'Aquí se conservan las fichas después del alta. Puedes consultar el resumen o recuperar un ingreso si se registró el alta por error.'
    );
    $('#back').onclick = close;
    $('#next')?.addEventListener('click', () => openArchive(true));
    $('#modal')
      .querySelectorAll('[data-archive]')
      .forEach(
        b => (b.onclick = () => showSummary([rows[Number(b.dataset.archive)]]))
      );
    $('#modal').querySelectorAll('[data-restore]').forEach(button=>{button.onclick=()=>restoreArchivedCase(rows[Number(button.dataset.restore)]);});
  } catch (err) {
    if (valid()) modal('Archivo', alertPanel(fmtErr(err)));
  }
}
function restoreArchivedCase(c) {
  const available=allBeds(s).filter(b=>!s.cases[b]);
  const preferred=available.includes(c.bed)?c.bed:'';
  modal('Recuperar alta accidental',
    '<p>Se anulará el alta archivada y se recuperará el mismo ingreso, con su fecha inicial, historia, evoluciones y pendientes. No se cuenta un ingreso nuevo.</p>'+
    '<p><strong>'+e(c.bed)+' · '+e(diagnosisTitle(c.diagnosis))+'</strong></p><label>Cama de destino<select id="restore-bed"'+(!available.length?' disabled':'')+'>'+
    '<option value="">'+(available.length?'Selecciona una cama libre':'No hay camas libres')+'</option>'+opts(available.map(b=>[b,b]),preferred)+'</select></label>',
    '<button id="restore-cancel">Volver al archivo</button><button id="restore-confirm" class="primary"'+(!available.length?' disabled':'')+'>Confirmar recuperación</button>');
  $('#restore-cancel').onclick=()=>askBeforeLeaving(() => openArchive());
  $('#restore-confirm').onclick=()=>{
    const bed=$('#restore-bed').value;
    if(!bed) return merror('Selecciona una cama libre.');
    mutate({action:'restore',archiveId:c.id,bed},()=>openCase(bed));
  };
}
const statisticsDetails = new WeakMap();
function groupAttrs(key, title) {
  return `type="button" data-stat-group="${e(key)}" data-group-title="${e(title)}" aria-haspopup="dialog" title="Ver detalle · ${e(title)}"`;
}
function statsMetric(key, label, value, note = '') {
  const content = '<span>' + e(label) + '</span><strong>' + e(value) +
    '</strong>' + (note ? '<small>' + e(note) + '</small>' : '');
  return value === 0 || value === '—' ? '<div class="stat-kpi">' + content + '</div>' :
    '<button class="stat-kpi" ' + groupAttrs(key,label) + '>' + content + '</button>';
}
const daysLabel = n => n === null ? '—' : n.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' d';
function groupValue(key, label, value, content = e(value)) {
  return value ? `<button class="stat-value" ${groupAttrs(key,label)} aria-label="${e(label)} · ${e(value)}">${content}</button>` : content;
}
function statsTable(rows) {
  return '<div class="stat-table">' + rows.map(([label, count, key]) =>
    '<div><span>' + e(label) + '</span><strong>' + groupValue(key,label,count) + '</strong></div>').join('') + '</div>';
}

function detailRows(group, rows, today) {
  const history = group.startsWith('history-');
  const byStay = group.startsWith('stay') || group === 'history-stay';
  const byDelay = /^(delay|above|eligible)-/.test(group);
  return rows.map(row => {
    const c = row.record || row;
    const discharged = c.dischargedAt ? madridDay(c.dischargedAt) : null;
    const stay = stayDays(c.admission, s.cases[c.bed] === c ? today : discharged);
    const orderDate = row.event?.date || (group.startsWith('history-discharge') ? discharged : c.admission);
    return { c, discharged, stay, orderDate, event: row.event, delay: row.delay };
  }).sort((a,b) => {
    if (byStay) return b.stay - a.stay;
    if (byDelay) return (b.delay?.days ?? -1) - (a.delay?.days ?? -1);
    if (history) return (b.orderDate || '').localeCompare(a.orderDate || '');
    return a.c.bed.localeCompare(b.c.bed, 'es', { numeric:true });
  });
}
function detailRowHtml({c, discharged, stay, event, delay}, group, index) {
  // A reused bed must never link an archived admission to the new occupant.
  const active = s.cases[c.bed] === c;
  const history = group.startsWith('history-');
  const info = [];
  if (event) info.push('Hito ' + displayDate(event.date));
  if (/^(delay|above|eligible)-/.test(group))
    info.push(delay ? displayDate(delay.date) + ' · ' + daysLabel(delay.days) : 'Sin fecha válida');
  if (group.startsWith('transfer-') || delay)
    info.push(transferLabel(c.transfer), c.destination || 'Destino no indicado');
  const admissionGroup = history && !event && !group.startsWith('history-discharge') && group !== 'history-stay';
  const service = admissionGroup ? c.admissionCargo || c.cargo : c.cargo;
  if (!event && !delay) info.push(['ictus','general'].includes(service) ? cargoName(service) : 'Sin cargo registrado');
  if (admissionGroup) {
    const location = zones.find(([key]) => key === (c.admissionZone || zone(c.bed)));
    info.push((location?.[1] || 'Sin ubicación registrada') +
      (!c.admissionZone || !c.admissionCargo ? ' (último dato conocido)' : ''));
  }
  info.push('Ingreso ' + displayDate(c.admission));
  if (!active) info.push('Alta ' + displayDate(discharged));
  if (stay !== null) info.push('Estancia ' + daysLabel(stay));
  return `<div class="stat-patient">
    <div><strong>${e(c.bed)}</strong> · ${active ? e(diagnosisTitle(c.diagnosis)) : 'Alta archivada'}
      <small>${e(info.join(' · '))}</small>
    </div>
    ${active ? '<button data-detail-index="' + index + '" aria-label="Ficha de ' + e(c.bed) + '">Ficha</button>' : ''}
  </div>`;
}
function openStatisticsGroup(button) {
  if (pending) return;
  const content = $('#stats-content');
  const group = button.dataset.statGroup, title = button.dataset.groupTitle;
  const previous = group.startsWith('previous-');
  const key = previous ? group.slice('previous-'.length) : group;
  const page = document.scrollingElement || document.documentElement;
  const top = page.scrollTop, panel = button.closest('[role="tabpanel"]');
  const opened = pageNavigation.openStatisticsList(() => {
    dismissModal();
    const target = button.isConnected ? button : panel.querySelector('[data-stat-group="' + group + '"]');
    (target || panel).focus({preventScroll:true});
    page.scrollTop = top;
  });
  if (!opened) return;
  let limit = 50;
  function show(scroll = 0, focusIndex = null) {
    const {groups, today, comparison} = statisticsDetails.get(content);
    const rows = detailRows(key, groups.get(group) || [], today);
    const unit = key.startsWith('history-event-') ? 'hito' : key.startsWith('history-') ? 'episodio' : 'paciente';
    const period = previous ? ' · ' + statsPeriodText(true, comparison.period.from, comparison.period.to)
      : key.startsWith('history-') && !key.endsWith('-all') ? ' · ' + statsPeriodText(true) : '';
    modal(title, `<p class="detail-count">${rows.length} ${unit}${rows.length === 1 ? '' : 's'}${e(period)}</p>
      <div id="stat-detail"></div><button id="detail-more">Mostrar más</button>`);
    const list = $('#stat-detail'), more = $('#detail-more');
    const append = (from) => {
      list.insertAdjacentHTML('beforeend',rows.slice(from,limit).map((row,i) => detailRowHtml(row,key,from+i)).join(''));
      more.hidden = limit >= rows.length;
    };
    append(0);
    more.onclick = () => { const from = limit; limit += 50; append(from); };
    list.refreshAfterSave = async (offset = $('#modal .modalbody').scrollTop) => {
      modal(title, '<p role="status">Actualizando el listado…</p>');
      const waiting = $('#modal .modalbody');
      const refresh = loadStatsArchive();
      if (key.startsWith('history-')) await refresh;
      if (!waiting.isConnected || !$('#modal').open) return;
      if (key.startsWith('history-') && !statsComplete) { close(); return; }
      show(offset);
    };
    list.onclick = event => {
      const item = event.target.closest('[data-detail-index]');
      if (!item || pending) return;
      const index = Number(item.dataset.detailIndex);
      const c = rows[index].c, revision = s.revision, offset = $('#modal .modalbody').scrollTop;
      if (s.cases[c.bed] !== c) return;
      if (pageNavigation.openStatisticsCase(() => {
        if (revision !== s.revision) list.refreshAfterSave(offset);
        else show(offset, index);
      })) {
        openCase(c.bed);
        $('#close').focus({preventScroll:true});
      }
    };
    $('#modal .modalbody').scrollTop = scroll;
    (list.querySelector('[data-detail-index="' + focusIndex + '"]') || $('#close')).focus({preventScroll:true});
  }
  show();
}
function openStatisticsPatient(button) {
  const bed = button.dataset.statBed;
  if (pending || !s.cases[bed]) return;
  const caseId = s.cases[bed].id;
  const panel = button.closest('[role="tabpanel"]');
  const list = button.closest('[data-stat-list]');
  const listTop = list.scrollTop;
  const page = document.scrollingElement || document.documentElement;
  const pageTop = page.scrollTop;
  const buttonTop = button.getBoundingClientRect().top;
  const revision = s.revision;
  const opened = pageNavigation.openStatisticsCase(() => {
    dismissModal();
    // A read-only visit keeps the original panels, filters and list nodes intact.
    if (revision !== s.revision) loadStatsArchive();
    const currentList = panel.querySelector('[data-stat-list="' + list.dataset.statList + '"]');
    const target = currentList && [...currentList.querySelectorAll('[data-stat-bed]')]
      .find(item => s.cases[item.dataset.statBed]?.id === caseId);
    if (currentList) currentList.scrollTop = listTop;
    (target || panel).focus({preventScroll:true});
    page.scrollTop = pageTop;
    if (target && target !== button) page.scrollTop += target.getBoundingClientRect().top - buttonTop;
  });
  if (opened) openCase(bed);
}
function statsPatients(cs, list, transfer = false) {
  if (!cs.length) return '<p class="muted">No hay pacientes en este grupo.</p>';
  return '<div class="stat-patient-list" data-stat-list="' + list + '">' + [...cs].sort((a,b) => a.bed.localeCompare(b.bed, 'es', {numeric:true})).map(c =>
    '<div class="stat-patient"><div><strong>' + e(c.bed) + '</strong> · ' + e(diagnosisTitle(c.diagnosis)) +
    (transfer ? '<small>' + e(transferLabel(c.transfer)) + ' · ' + e(c.destination || 'Destino no indicado') +
      ' · ' + e(latestTransferDate(c)) + '</small>' + transferDelayCompact(c) : '<small>' + e(cargoName(c.cargo)) + '</small>') +
    '</div><button data-stat-bed="' + e(c.bed) + '">Ficha</button></div>').join('') + '</div>';
}
function plannedPatients(key, label, patients) {
  const count = groupValue(key, label, patients.length);
  return '<h4 class="planned-heading">' + label + ' <span>· ' + count + '</span></h4>' + statsPatients(patients,key);
}
function updateRange() {
  const today = date();
  if (statsRange === 'seven') { statsStart = sevenDays(today)[0]; statsEnd = today; }
  if (statsRange === 'month') { statsStart = today.slice(0,7) + '-01'; statsEnd = today; }
  if (statsRange === 'all') { statsStart = ''; statsEnd = today; }
}
function statisticsExportReady(daily) {
  return statsPage && statsComplete && statsRevision === s.revision && !s.resetJob &&
    (daily || ($('#stats-start')?.value === statsStart && $('#stats-end')?.value === statsEnd));
}
function bindStatisticsReportActions() {
  const types = $('.stats-document-types');
  const daily = () => types.querySelector('input[value="daily"]').checked;
  const actions = bindReportActions(() => {
    if (daily()) return makeDailyReport(s, statsArchive);
    const { x, comparison } = statisticsDetails.get($('#stats-content'));
    // The executive report always compares dated periods. Respect an open custom comparison.
    const prior = !comparison && comparisonPeriod(statsStart, statsEnd);
    return { kind: 'statistics', statistics: statisticsSnapshot(x, statsStart, statsEnd, statsArchive.length),
      comparison: comparison || (prior ? periodComparison(x, Object.values(s.cases), statsArchive, prior) : null),
      indicators: statsIndicatorSettings };
  }, {
    prefix: 'stats', available: () => statisticsExportReady(daily()), active: () => statsPage,
    context: () => JSON.stringify([s.revision, statsRevision, statsArchive.length, date(),
      daily() ? 'daily' : [statsStart, statsEnd, compareOpen, compareFrom, statsIndicatorSettings]]),
  });
  types.onchange = actions.refresh;
  $('#stats-document').ontoggle = event => { if (event.target.open) actions.refresh(); };
  return actions;
}

const statsInfoIcon = icon('<circle cx="12" cy="12" r="9.25"/><path d="M11 11h1v5m-1 0h2"/><circle cx="12" cy="7.5" r="1.15" fill="currentColor" stroke="none"/>');
function infoTitle(id, title, level) {
  const label = 'Información sobre ' + e(title);
  return `<div class="stats-title"><${level}>${e(title)}</${level}><button type="button" class="stats-info"
    aria-expanded="false" aria-controls="${id}" aria-label="${label}" title="${label}">${statsInfoIcon}</button></div>`;
}
function infoPanel(id, explanation) {
  return `<p class="stats-explanation" id="${id}" hidden>${e(explanation)}</p>`;
}
function infoHeading(id, title, explanation, level = 'h3') {
  return '<div class="stats-heading">' + infoTitle(id, title, level) + infoPanel(id, explanation) + '</div>';
}
function statsHeading(key, title, explanation, level) {
  return infoHeading('stats-help-' + key, title, explanation, level);
}
function setInfoOpen(button, open) {
  const panel = document.getElementById(button.getAttribute('aria-controls'));
  panel.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  if (open && panel.id === 'modal-help') panel.parentElement.scrollTop = 0;
}
function dismissInfo(dialog) {
  const button = dialog.querySelector('.stats-info[aria-expanded="true"]');
  if (!button) return false;
  setInfoOpen(button, false);
  button.focus({preventScroll:true});
  return true;
}
// The app root survives map refreshes and dialog replacements. Bind once.
$('#app').addEventListener('click', event => {
  const button = event.target.closest('.stats-info');
  if (button) setInfoOpen(button, button.getAttribute('aria-expanded') !== 'true');
});
$('#app').addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || $('.secondary-menu[open]')) return;
  const button = event.target.closest('.stats-info[aria-expanded="true"]');
  if (button) {
    event.preventDefault();
    setInfoOpen(button, false);
  } else {
    const dialog = event.target.closest('dialog[open]');
    if (dialog && dismissInfo(dialog)) event.preventDefault();
  }
});
function statisticsPies(charts) {
  const labels = { cargo: 'Por cargo', location: 'Por ubicación' };
  return '<div class="stat-two stat-pies">' +
    '<div class="stat-pie-selector" role="radiogroup" aria-label="Distribución de los ingresados">' +
    charts.map(({key}) => '<label><input type="radio" name="census-chart" value="' + key +
      '" aria-controls="pie-' + key + '"' + (statsChart === key ? ' checked' : '') + '>' +
      '<span>' + labels[key] + '</span></label>').join('') +
    '</div>' + charts.map(statisticsPie).join('') + '</div>';
}
function statisticsPie(chart) {
  const keys = chart.key === 'cargo' ? ['ictus','general','unknown'] : ['area-own','outside'];
  const legend = chart.slices.map((slice,i) => {
    const percent = slice.count && !percentFitsSlice(slice.count, chart.total)
      ? ' <small>' + e(chartPercent(slice.count, chart.total)) + '</small>' : '';
    return '<li><span class="stat-pie-swatch" style="background:' + slice.color + '" aria-hidden="true"></span>' +
      '<span>' + e(slice.label) + '</span><strong>' + groupValue(keys[i],slice.label,slice.count) + percent + '</strong></li>';
  }).join('');
  return '<figure class="stat-panel stat-pie' + (statsChart === chart.key ? ' selected' : '') +
    '" id="pie-' + chart.key + '" data-chart="' + chart.key + '"><h3>' + e(chart.title) + '</h3>' +
    '<div class="stat-pie-visual">' + pieChartSvg(chart) + '</div>' +
    '<figcaption><ul class="stat-pie-legend">' + legend + '</ul></figcaption></figure>';
}
function indicatorTableHtml(group, delays) {
  return '<div class="indicator-table-scroll"><table class="indicator-table"><thead><tr>' + group.headers.map(h=>'<th scope="col">'+e(h)+'</th>').join('') +
    '</tr></thead><tbody>' + group.rows.map(([label,median,above,sample],i) => {
      const {key,eligible} = delays[i];
      return '<tr><th scope="row">' + e(label) + '</th><td>' +
        groupValue('delay-' + key,label + ' · Mediana',delays[i].sample ? median : null,e(median)) + '</td><td>' +
        groupValue('above-' + key,label + ' · ' + group.headers[2],delays[i].above,e(above)) + '</td><td>' +
        groupValue('eligible-' + key,label + ' · Todos los casos',eligible ? sample : null,e(sample)) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
}
function indicatorCriteriaHtml() {
  return '<details class="indicator-criteria"><summary>Criterios de estancia y demora</summary><form id="indicator-settings">' +
    statsIndicatorSettings.stayThresholds.map((n,i)=>'<label>Umbral de estancia '+(i+1)+' (días)<input type="number" name="stay'+i+'" min="1" max="3650" step="1" required value="'+n+'"></label>').join('') +
    '<label>Demora destacada (días)<input type="number" name="delay" min="0" max="3650" step="1" required value="'+statsIndicatorSettings.delayThreshold+'"></label>' +
    '<button type="submit">Aplicar criterios</button><button type="button" id="indicator-defaults">Restablecer 7, 14, 30 y 2 días</button>' +
    '<p id="indicator-error" data-feedback="error" role="alert"></p></form></details>';
}
function bindIndicatorSettings() {
  const form=$('#indicator-settings');
  if (!form) return;
  const apply = value => {
    statsIndicatorSettings=indicatorSettings(value);
    form.reset();
    let stored = true;
    try { localStorage.setItem(indicatorSettingsKey,JSON.stringify(statsIndicatorSettings)); } catch { stored = false; }
    drawStatistics();
    if (stored) notifySuccess('Criterios aplicados.');
    else feedback($('#indicator-error'), 'error', 'Criterios aplicados solo en esta sesión. El navegador no ha podido guardarlos.');
  };
  form.onsubmit=event=>{
    event.preventDefault();
    try { apply({stayThresholds:[0,1,2].map(i=>Number(form.elements['stay'+i].value)),delayThreshold:Number(form.elements.delay.value)}); }
    catch (error) { feedback($('#indicator-error'), 'error', fmtErr(error)); }
  };
  $('#indicator-defaults').onclick=()=>apply(defaultIndicatorSettings());
}
// The bar scales to the larger of capacity and census so the excess stays visible.
function occupancyBar(occupied, capacity) {
  const scale = Math.max(occupied, capacity, 1);
  const filled = 100 * Math.min(occupied, capacity) / scale;
  return `<div class="occupancy-bar" aria-hidden="true">
    <span class="occupancy-fill" style="width:${filled}%"></span>
    ${occupied > capacity ? '<span class="occupancy-excess"></span>' : ''}
  </div>`;
}
function occupancyArea({key, label, occupied, capacity, free, percent}) {
  return `<li data-area="${key}">
    <div class="occupancy-line"><span>${e(label)}</span><strong>${groupValue('area-' + key,label,occupied ? indicatorPercent(percent) : null,indicatorPercent(percent))}</strong></div>
    ${occupancyBar(occupied, capacity)}
    <div class="occupancy-line occupancy-counts">
      <span>${occupied} de ${capacity} ${occupied === 1 ? 'ocupada' : 'ocupadas'}</span>
      <span class="${free ? 'beds-free' : ''}">${free} ${free === 1 ? 'libre' : 'libres'}</span>
    </div>
  </li>`;
}
function occupancyPanel({serviceOccupancy, occupancy}, tables) {
  const {occupied, assigned, percent, excess} = serviceOccupancy;
  const status = excess
    ? excess + (excess === 1 ? ' paciente' : ' pacientes') + ' por encima de la dotación'
    : 'Sin exceso sobre la dotación';
  return `<div class="stat-two stat-operational occupancy-panel" data-indicator="occupancy">
    <div class="stat-panel service-occupancy${excess ? ' over-capacity' : ''}" data-indicator="service-occupancy">
      ${statsHeading('service', tables.serviceOccupancy.title, tables.serviceOccupancy.note)}
      <div>
        <div class="occupancy-line service-figures">
          <strong>${groupValue('active','Pacientes ingresados',occupied,occupied + ' / ' + assigned)}</strong><strong>${indicatorPercent(percent)}</strong>
        </div>
        <div class="occupancy-caption">Ingresados / camas asignadas</div>
        ${occupancyBar(occupied, assigned)}
        <div class="occupancy-status">${status}</div>
      </div>
    </div>
    <div class="stat-panel physical-occupancy">
      ${statsHeading('beds', 'Ocupación física de camas', tables.occupancy.note)}
      <ul>${occupancy.map(occupancyArea).join('')}</ul>
    </div>
  </div>`;
}
function activityChartHtml(stats) {
  const {title, unit, series, rows} = activityChart(stats);
  const headers = series.map(s => `<th scope="col" style="--series:${s.color}">${s.label}</th>`).join('');
  const body = rows.map(({day, label, values}) => {
    const bars = values.map(({fraction},i) =>
      `<span><i style="width:${fraction * 100}%;background:${series[i].color}"></i></span>`).join('');
    const cells = values.map(({count},i) => {
      const {prefix, label: name} = series[i];
      return `<td>${groupValue(prefix + day, name + ' · ' + label, count)}</td>`;
    }).join('');
    return `<tr><th scope="row"><div><time datetime="${day}">${label}</time>
      <span class="activity-bars" aria-hidden="true">${bars}</span></div></th>${cells}</tr>`;
  }).join('');
  return `<div class="stat-panel"><h3 id="activity-chart-title">${title}</h3>
    <div class="stat-chart" role="region" aria-labelledby="activity-chart-title" tabindex="0">
      <table aria-labelledby="activity-chart-title"><thead><tr><th scope="col">${unit}</th>${headers}</tr></thead>
      <tbody>${body}</tbody></table>
    </div></div>`;
}
function comparisonHtml(period, comparison, groups) {
  if (!period) return '';
  const toggle = `<button id="compare-toggle" type="button" aria-expanded="${!!comparison}" aria-controls="comparison-body">
    ${icon('<path d="M3 5h14m-4-4 4 4-4 4M21 19H7m4-4-4 4 4 4"/>')}
    Comparar periodos <small>${period.days} ${period.days === 1 ? 'día' : 'días'}</small>
  </button>`;
  if (!comparison) return `<div class="comparison">${toggle}<div id="comparison-body" hidden></div></div>`;
  const cell = (row, prior) => {
    const value = prior ? row.before : row.value;
    const text = prior ? row.priorText : row.currentText;
    const key = (prior ? 'previous-' : '') + row.id;
    const label = row.label + (prior ? ' · Anterior' : ' · Selección');
    return value !== null && (value || row.id === 'history-stay') ? groupValue(key, label, text) : e(text);
  };
  const sections = comparison.sections.map(section =>
    `<tbody><tr><th colspan="4" scope="rowgroup">${e(section.title)}</th></tr>` +
    section.rows.map(row => `<tr>
      <th scope="row">${e(row.label)}</th><td>${cell(row,false)}</td><td>${cell(row,true)}</td>
      <td>${e(row.change)}${row.percent ? '<small>' + e(row.percent) + '</small>' : ''}</td>
    </tr>`).join('') + '</tbody>').join('');
  return `<div class="comparison">${toggle}
    <div id="comparison-body">
      <div class="comparison-ranges">
        <div><strong>Selección</strong>${statsPeriodText(true)}</div>
        <div><strong>Anterior</strong>${statsPeriodText(true,period.from,period.to)}</div>
        <div class="comparison-input">
          <label for="compare-date">Inicio anterior</label>
          <input id="compare-date" type="date" required max="${period.latest}" value="${period.from}">
          <button type="button" id="compare-reset" title="Usar el periodo inmediatamente anterior"
            aria-label="Usar el periodo inmediatamente anterior" ${period.from === period.latest ? 'disabled' : ''}>
            ${icon('<path d="M3 4v6h6M3 10a9 9 0 1 1 2 8"/>')}
          </button>
        </div>
      </div>
      <p role="alert" id="compare-error" data-feedback="error"></p>
      ${comparison.notice ? '<p class="comparison-note">' + e(comparison.notice) + '</p>' : ''}
      <table aria-label="Comparación de periodos">
        <thead><tr><th scope="col">Indicador</th><th scope="col">Selección</th><th scope="col">Anterior</th><th scope="col">Cambio</th></tr></thead>
        ${sections}
      </table>
      ${groups.get('previous-history-stay').length < groups.get('previous-history-discharged').length
        ? '<p class="comparison-note">' + e(comparison.sample) + '</p>' : ''}
    </div>
  </div>`;
}
function bindComparison() {
  const toggle = $('#compare-toggle');
  if (!toggle) return;
  const update = id => {
    drawStatistics(true);
    $(id)?.focus({ preventScroll:true });
  };
  toggle.onclick = () => {
    compareOpen = !compareOpen;
    update('#compare-toggle');
  };
  const input = $('#compare-date');
  if (!input) return;
  input.onchange = () => {
    if (!input.value || !comparisonPeriod(statsStart,statsEnd,input.value)) {
      $('#compare-error').textContent = 'Elige una fecha hasta el ' + displayDate(input.max) + ' para que los periodos no se solapen.';
      input.value = input.defaultValue;
      return;
    }
    compareFrom = input.value === input.max ? '' : input.value;
    update('#compare-date');
  };
  $('#compare-reset').onclick = () => {
    compareFrom = '';
    update('#compare-date');
  };
}
function drawStatistics(historyOnly = false) {
  if (!statsPage || !$('#stats-content')) return;
  const active = Object.values(s.cases);
  const groups = new Map(), today = date();
  const x = calculateStatistics(active, statsArchive, statsStart, statsEnd, today, groups);
  const indicators = currentIndicators(s,today,statsIndicatorSettings,groups), tables = indicatorTables(indicators);
  const period = comparisonPeriod(statsStart,statsEnd,compareFrom);
  const comparison = statsComplete && compareOpen && period ? periodComparison(x,active,statsArchive,period,groups) : null;
  statisticsDetails.set($('#stats-content'), { groups, today, x, comparison });
  statsReportActions?.refresh();
  const current = '<section class="stat-section">' +
    statsHeading('census', 'Censo actual', 'El censo incluye a los pacientes que siguen ingresados, con independencia del periodo histórico elegido. La estancia se cuenta en días naturales desde el ingreso hasta hoy.', 'h2') +
    '<div class="stat-kpis census-summary">' +
    statsMetric('active', 'Pacientes ingresados', x.active) +
    statsMetric('stay', 'Estancia media actual', daysLabel(x.activeStay)) + '</div>' +
    occupancyPanel(indicators, tables) +
    statisticsPies(censusDistributions(x)) +
    '<div class="stat-panel stat-operational" data-indicator="prolonged">' +
      statsHeading('stays', tables.prolonged.title, tables.prolonged.note +
        ' Se cuentan las estancias que superan cada umbral. Los criterios se guardan en este navegador y se incluyen en el PDF.') +
      '<div class="stat-kpis">' +
      indicators.prolonged.map(r=>statsMetric('stay-' + r.threshold,'Más de '+r.threshold+' días',indicators.active && !indicators.validStays ? '—' : r.count,indicatorPercent(r.percent))).join('') +
      '</div>' + (indicators.missingStays ? '<p class="stat-note">Sin fecha de ingreso válida: ' + indicators.missingStays + ' de ' + indicators.active + '.</p>' : '') +
      indicatorCriteriaHtml() + '</div>' +
    '<div class="stat-two"><div class="stat-panel"><h3>Ingresados por ubicación</h3>' +
      statsTable(x.activeZones.map(z => [z.label, z.count, 'zone-' + z.key])) + '</div>' +
      '<div class="stat-panel"><h3>Planificación de salidas</h3>' +
        plannedPatients('forecast', 'Previsión de alta', x.forecast) +
        plannedPatients('exitUnit', 'Posible salida de Unidad de Ictus', x.exitUnit) + '</div></div></section>';
  const pending = '<section class="stat-section">' +
    statsHeading('transfers', 'Traslados · situación actual', 'Solo se muestran los pacientes que siguen ingresados. Los traslados denegados se cuentan aparte de los pendientes.', 'h2') +
    '<div class="stat-kpis">' +
    x.currentTransfer.map(t => statsMetric('transfer-' + t.stage, t.label, t.count)).join('') + '</div>' +
    '<div class="stat-panel stat-operational" data-indicator="delays">' +
      statsHeading('delays', tables.delays.title, tables.delays.note) +
      indicatorTableHtml(tables.delays, indicators.delays) + '</div>' +
    '<div class="stat-two"><div class="stat-panel"><h3>Traslados pendientes</h3>' + statsPatients(x.currentPending,'currentPending',true) +
    '</div><div class="stat-panel"><h3>Traslados denegados</h3>' + statsPatients(x.currentDenied,'currentDenied',true) + '</div></div></section>';
  let history;
  if (!statsComplete) {
    history = '<section class="stat-section"><h2>Actividad del periodo</h2><p class="muted">Los indicadores históricos se mostrarán al terminar de consultar el archivo, para evitar cifras incompletas.</p></section>';
  } else {
    groups.set('history-discharge-all', statsArchive);
    const totalsOpen = $('#history-totals')?.open;
    const stayNote = x.staySample < x.discharged
      ? x.staySample + ' de ' + x.discharged + (x.discharged === 1 ? ' alta con fechas válidas' : ' altas con fechas válidas') : '';
    history = '<section class="stat-section">' +
      statsHeading('history', 'Actividad del periodo', 'Se cuentan los ingresos y las altas que tuvieron lugar en el intervalo elegido. La estancia al alta se calcula en días naturales desde el ingreso. Un cambio de cama no cuenta como un nuevo ingreso.', 'h2') +
      '<div class="stat-section-head"><p>' +
      (statsStart ? displayDate(statsStart) : 'Desde el primer registro') + ' — ' + displayDate(statsEnd) + '</p></div>' +
      '<div class="stat-kpis history-summary">' + statsMetric('history-admitted', 'Ingresos en el periodo', x.admitted) +
      statsMetric('history-discharged', 'Altas efectivas', x.discharged) +
      statsMetric('history-stay', 'Estancia media al alta', daysLabel(x.meanStay), stayNote) + '</div>' +
      '<details id="history-totals"' + (totalsOpen ? ' open' : '') + '><summary>Registro acumulado</summary>' +
        statsTable([['Ingresos totales', x.totalAll, 'history-all'], ['Altas totales', statsArchive.length, 'history-discharge-all']]) +
      '</details>' + comparisonHtml(period, comparison, groups) +
      '<div class="stat-two">' + activityChartHtml(x) +
      '<div class="stat-panel"><h3>Ingresos por cargo</h3>' +
      statsTable([['Ictus',x.admittedIctus,'history-ictus'],['Neurología General',x.admittedGeneral,'history-general']]) + '<h3>Ingresos por ubicación</h3>' +
      statsTable(x.admissionZones.map(z => [z.label,z.count,'history-zone-' + z.key])) +
      (x.legacy ? '<p class="stat-note">Ingresos sin cargo o ubicación inicial: ' + x.legacy + '. Se usa el último dato conocido.</p>' : '') +
      '</div></div><div class="stat-panel stat-events">' +
      statsHeading('events', 'Actividad de traslados en el periodo', 'Cada hito se cuenta en la fecha en que ocurrió, incluso si el paciente ya ha recibido el alta. Una misma solicitud puede tener varios hitos.') +
      '<div class="stat-kpis">' + x.transferHistory.map(t => statsMetric('history-event-' + t.stage,t.label,t.count)).join('') + '</div></div></section>';
  }
  $('#stats-history-content').innerHTML = history;
  bindComparison();
  if (historyOnly) return;
  const criteriaOpen = $('.indicator-criteria')?.open;
  const criteria = criteriaChanged() ? $('#indicator-settings') : null;
  $('#stats-panel-census').innerHTML = current;
  $('#stats-panel-transfers').innerHTML = pending;
  if (criteriaOpen) $('.indicator-criteria').open = true;
  $('.stat-pie-selector').onchange = event => {
    statsChart = event.target.value;
    $('.stat-pies').querySelectorAll('[data-chart]').forEach(figure => {
      figure.classList.toggle('selected', figure.dataset.chart === statsChart);
    });
  };
  if (criteria) $('#indicator-settings').replaceWith(criteria);
  else bindIndicatorSettings();
  $('#stats-content').querySelectorAll('[data-stat-bed]').forEach(button => {
    button.onclick = () => openStatisticsPatient(button);
  });
}
async function loadStatsArchive(append = false) {
  const token = ++statsLoadId;
  if (!append) {
    statsArchive = [];
    statsCursor = null;
    statsComplete = false;
    statsRevision = s.revision;
  }
  const stateEl = $('#stats-load');
  if (!stateEl) return;
  stateEl.innerHTML = '<span>Consultando el archivo de altas…</span>';
  drawStatistics();
  try {
    if (demo) {
      statsArchive = archive.map(statsArchiveRow);
      statsComplete = true;
    } else {
      for (let i = 0; i < 15; i++) {
        const r = (await registryApi.get('/api/statistics/archive', { params: {
          revision: statsRevision, ...(statsCursor ? { cursor: statsCursor } : {}),
        } })).data;
        if (token !== statsLoadId || !statsPage) return;
        statsArchive.push(...r.items);
        statsCursor = r.nextToken || null;
        if (!statsCursor) { statsComplete = true; break; }
      }
    }
    if (token !== statsLoadId || !statsPage) return;
    stateEl.innerHTML = statsComplete
      ? ''
      : '<span>Archivo en curso · ' + statsArchive.length + ' altas consultadas</span><button id="stats-more">Continuar consulta</button>';
    $('#stats-more')?.addEventListener('click', () => loadStatsArchive(true));
    drawStatistics(true);
  } catch (err) {
    if (token !== statsLoadId || !statsPage) return;
    stateEl.innerHTML = '<span role="alert" data-feedback="error">' + e(fmtErr(err)) + '</span><button id="stats-retry">Actualizar estadísticas</button>';
    $('#stats-retry').onclick = () => $('#stats-refresh').click();
  }
}
function statsPeriodText(short, from = statsStart, to = statsEnd) {
  const format = new Intl.DateTimeFormat('es-ES', {
    day: 'numeric', month: short ? 'short' : 'long', year: 'numeric', timeZone: 'UTC',
  });
  const end = new Date(to);
  if (!from) return 'Hasta ' + format.format(end);
  const start = new Date(from);
  return format.formatRange ? format.formatRange(start, end) : displayDate(from) + ' – ' + displayDate(to);
}
function bindStatisticsTabs(previousTab) {
  const tabs = [...$('.stats-tabs').querySelectorAll('[role="tab"]')];
  function selectTab(selected) {
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
    }
  }
  tabs.forEach((tab, index) => {
    tab.onclick = () => selectTab(tab);
    tab.onkeydown = event => {
      const target = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0, End: tabs.length - 1,
      }[event.key];
      if (!Number.isInteger(target)) return;
      event.preventDefault();
      selectTab(tabs[target]);
      tabs[target].focus();
    };
  });
  selectTab(tabs.find(tab => tab.id === previousTab) || tabs[0]);
}
function statisticsPageHtml() {
  const back = icon('<path d="M20 12H4m7-7-7 7 7 7"/>');
  const census = icon('<path d="M2 5v15m20 0v-7a3 3 0 0 0-3-3h-8v6M2 16h20"/><circle cx="6.5" cy="10.5" r="2.4"/>');
  const historyIcon = icon('<path d="M3 3v18h18M8 16v-5m5 5V5m5 11V8"/>');
  const ranges = [['seven','Últimos 7 días'],['month','Mes actual'],['all','Todo el registro'],['custom','Intervalo personalizado']];
  return `<div class="page-head stats-head">
    <button id="stats-back" aria-label="Volver al mapa de camas" title="Volver al mapa de camas">${back}</button>
    <h1>Estadísticas</h1>
    ${documentMenu('stats')}
  </div>
  ${demo ? '<div class="pilot">Demostración local · Los cambios no llegan al servidor.</div>' : ''}
  <div class="stats-toolbar">
    <div class="stats-tabs" role="tablist" aria-label="Secciones de estadísticas">
      <button id="stats-tab-census" role="tab" aria-controls="stats-panel-census" aria-label="Censo actual">${census}<span>Censo<span class="tab-extra"> actual</span></span></button>
      <button id="stats-tab-transfers" role="tab" aria-controls="stats-panel-transfers">${transferIcon}<span>Traslados</span></button>
      <button id="stats-tab-history" role="tab" aria-controls="stats-panel-history" aria-label="Actividad histórica">${historyIcon}<span>Actividad<span class="tab-extra"> histórica</span></span></button>
    </div>
    <div class="stats-sync">
      <span id="status" role="status"></span>
      <button id="stats-refresh">${refreshIcon}Actualizar</button>
    </div>
  </div>
  <p id="stats-period-error" class="report-status" data-feedback="error" role="alert"></p>
  <div id="stats-load" class="stats-load" role="status"></div>
  <p id="stats-status" class="report-status" role="status" aria-live="polite"></p>
  <div id="stats-content">
    <div id="stats-panel-census" role="tabpanel" aria-labelledby="stats-tab-census" tabindex="0"></div>
    <div id="stats-panel-transfers" role="tabpanel" aria-labelledby="stats-tab-transfers" tabindex="0" hidden></div>
    <div id="stats-panel-history" role="tabpanel" aria-labelledby="stats-tab-history" tabindex="0" hidden>
      <div class="stats-period">
        <div class="stats-picker">
          ${calendarIcon}<span id="stats-period-name" aria-hidden="true"></span>
          <span id="stats-period-short" aria-hidden="true"></span>
          <select id="stats-range" aria-label="Periodo histórico" aria-describedby="stats-period-long">${opts(ranges,statsRange)}</select>
        </div>
        <span id="stats-period-long"></span>
        <div id="stats-dates" hidden>
          <label>Desde<input id="stats-start" type="date" required max="${date()}"></label>
          <label>Hasta<input id="stats-end" type="date" required max="${date()}"></label>
        </div>
      </div>
      <div id="stats-history-content"></div>
    </div>
  </div>`;
}
function showStats() {
  lastStatisticsDay = date();
  const previousTab = statsPage ? $('.stats-tabs [aria-selected="true"]')?.id : null;
  const wasDaily = statsPage && $('.stats-document-types input[value="daily"]')?.checked;
  pageNavigation.rendered('statistics');
  statsPage = true;
  statsComplete = false;
  updateRange();
  shell('<main class="dashboard statistics-page">' + statisticsPageHtml() + '</main>');
  bindStatisticsTabs(previousTab);
  $('#stats-content').addEventListener('click', event => {
    const button = event.target.closest('[data-stat-group]');
    if (button) openStatisticsGroup(button);
  });
  $('#stats-back').onclick = pageNavigation.backToMap;
  $('#stats-refresh').onclick = () => askBeforeLeaving(() => {
    $('#indicator-settings')?.reset();
    if (demo) showStats(); else refresh();
  }, undefined, true);
  showSync();
  const range = $('#stats-range'), start = $('#stats-start'), end = $('#stats-end');
  const periodError = $('#stats-period-error');
  function applyRange() {
    const custom = statsRange === 'custom';
    periodError.textContent = '';
    start.value = statsStart;
    end.value = statsEnd;
    start.disabled = end.disabled = !custom;
    $('#stats-dates').hidden = !custom;
    $('#stats-period-name').textContent = range.selectedOptions[0].textContent;
    $('#stats-period-long').textContent = custom ? '' : statsPeriodText(false);
    $('#stats-period-short').textContent = custom ? '' : statsPeriodText(true);
  }
  applyRange();
  if (wasDaily) $('.stats-document-types input[value="daily"]').checked = true;
  statsReportActions = bindStatisticsReportActions();
  range.onchange = () => {
    statsRange = range.value;
    compareFrom = '';
    if (statsRange === 'all') compareOpen = false;
    if (statsRange === 'custom' && !statsStart) statsStart = sevenDays()[0];
    updateRange();
    applyRange();
    drawStatistics();
  };
  start.onchange = end.onchange = () => {
    if (!start.value || !end.value || start.value > end.value || end.value > date()) {
      periodError.textContent = 'Selecciona un intervalo válido hasta hoy en Actividad histórica. Se mantienen los últimos resultados.';
      $('#stats-status').textContent = '';
      statsReportActions.refresh();
      return;
    }
    periodError.textContent = '';
    compareFrom = '';
    statsStart = start.value;
    statsEnd = end.value;
    drawStatistics();
  };
  loadStatsArchive();
}
const activityTime = at => new Date(at).toLocaleString('es-ES', {
  timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
function showActivity() {
  const rows = recentActivity(s);
  const trackedAt = Date.parse(s.activitySince);
  const startedRecently = !Number.isFinite(trackedAt) || trackedAt > Date.now() - 86400000;
  const truncated = Date.parse(s.activityTruncatedAt) >= Date.now() - 86400000;
  const groups = activityGroups.map(([type, label]) => {
    const items = rows.filter(row => row.type === type);
    return '<section class="activity-group"><h3>' + e(label) + '<span>' + items.length + '</span></h3>' +
      (items.length ? items.map(row => {
        const c = Object.values(s.cases).find(c => c.id === row.caseId);
        return '<article class="activity-row"><div class="activity-clock">' + e(activityTime(row.at)) + '</div>' +
          '<div class="activity-info"><strong>' + e(row.type === 'move' ? row.bed + ' → ' + row.target : row.bed) +
          '</strong><span> · ' + e(row.diagnosis) + '</span>' +
          (row.detail ? '<small>' + e(row.detail) + '</small>' : '') +
          '<small>' + e(row.actor) + '</small></div>' +
          (c ? '<button data-activity-case="' + e(c.id) + '">Ficha</button>' : '') + '</article>';
      }).join('') : '<p class="muted">Sin novedades.</p>') + '</section>';
  }).join('');
  modal('Novedades · últimas 24 horas',
    reportStatusPanel() +
    (startedRecently ? '<p class="activity-notice">El registro de novedades comienza con esta versión. No se reconstruyen operaciones anteriores.</p>' : '') +
    (truncated ? '<p class="activity-notice">Se ha alcanzado el límite de conservación de novedades. Se muestran las más recientes.</p>' : '') +
    '<div class="activity-total"><strong>' + rows.length + '</strong><span>registros de actividad</span></div>' + groups,
    '<button id="activity-close">Cerrar</button>' + documentMenu(),
    'Se muestran las operaciones registradas en todo el servicio durante las últimas 24 horas, independientemente de los filtros del mapa.');
  bindReportActions({ kind: 'activity' });
  $('#activity-close').onclick = close;
  $('#modal').querySelectorAll('[data-activity-case]').forEach(button => {
    button.onclick = () => {
      const c = Object.values(s.cases).find(c => c.id === button.dataset.activityCase);
      if (c) openCase(c.bed);
    };
  });
}
function transfers() {
  const cs = Object.values(s.cases).filter(
    transferPending
  );
  modal(
    'Pendientes de traslado',
    cs.length
      ? cs
          .map(
            c =>
              '<div class="archiverow"><div><strong>' +
              e(c.bed) +
              ' · ' +
              e(diagnosisTitle(c.diagnosis)) +
              '</strong><small>' +
              e(transferLabel(c.transfer)) +
              ' · ' +
              e(latestTransferDate(c)) +
              '</small><small>' +
              e(c.destination || 'Destino no indicado') +
              '</small>' + transferDelayCompact(c) + '</div><button data-trans="' +
              e(c.bed) +
              '">Ficha</button></div>'
          )
          .join('')
      : '<p>No hay traslados pendientes registrados.</p>'
  );
  $('#modal')
    .querySelectorAll('[data-trans]')
    .forEach(b => (b.onclick = () => openCase(b.dataset.trans)));
}
async function showTeam(confirmation = '') {
  const epoch = accessEpoch, ticket = ++dialogSequence;
  const valid = () => sessionValid(epoch) && ticket === dialogSequence;
  try {
    const { members } = (await registryApi.get('/api/team')).data;
    if (!valid()) return;
    modal(
      'Equipo del servicio',
      '<p>Autoriza solo a profesionales del equipo. Esta acción no envía mensajes.</p><label>Correo profesional<input id="email" type="email" placeholder="Correo del compañero"></label><button class="primary" id="invite">Autorizar correo</button><p id="invite-feedback" role="status"></p><h3>Miembros autorizados</h3>' +
        members
          .map(
            m =>
              '<div class="archiverow"><div><strong>' +
              e(m.name || m.email || 'Profesional') +
              '</strong><small>' +
              e(m.role) +
              '</small></div>' +
              (m.role === 'staff'
                ? '<button data-revoke="' +
                  e(m.userId) +
                  '">Retirar acceso</button>'
                : '') +
              '</div>'
          )
          .join(''),
      '', 'Cada profesional debe crear y confirmar su cuenta con el mismo correo que hayas autorizado.'
    );
    if (typeof confirmation === 'string' && confirmation)
      feedback($('#invite-feedback'), 'success', confirmation);
    $('#invite').onclick = async () => {
      const el = $('#email');
      if (!el.reportValidity() || !el.value) return;
      const email = el.value;
      const submit = $('#invite');
      submit.disabled = true;
      el.readOnly = true;
      $('#invite-feedback').textContent = '';
      try {
        const r = (await registryApi.post('/api/team/invite', { email }))
          .data;
        if (!el.isConnected || !$('#modal')?.open || el.value !== email) return;
        if (r.authorized !== true && !r.joinUrl) throw new Error('No se pudo confirmar la autorización.');
        el.value = '';
        $('#modal-error').textContent = '';
        await showTeam('Correo autorizado. Comparte el enlace ' + r.joinUrl + ' e indica al profesional que pulse «Crear mi cuenta» con el correo autorizado y lo confirme desde su bandeja de entrada.');
      } catch (err) {
        if (el.isConnected) merror(err);
      } finally {
        submit.disabled = false;
        el.readOnly = false;
      }
    };
    $('#modal')
      .querySelectorAll('[data-revoke]')
      .forEach(
        b =>
          (b.onclick = () => confirmAction({title:'Retirar acceso',
            message:'Este profesional dejará de tener acceso al registro compartido.', accept:'Retirar acceso'}, async () => {
            b.disabled = true;
            try {
              await registryApi.post('/api/team/remove', { userId: b.dataset.revoke });
              if (!b.isConnected) return;
              b.closest('.archiverow').remove();
              $('#modal-error').textContent = '';
              notifySuccess('Acceso retirado.');
            } catch (err) {
              b.disabled = false;
              if (b.isConnected) merror(err);
            }
          }))
      );
  } catch (err) {
    if (!valid()) return;
    if (typeof confirmation === 'string' && confirmation && $('#invite-feedback')) {
      feedback($('#invite-feedback'),'success',confirmation);
      merror('La lista no se pudo actualizar. Vuelve a abrir Equipo.');
    } else modal('Equipo', alertPanel(fmtErr(err)));
  }
}
function help() {
  const section = (symbol, title, body, className = '') =>
    `<details name="quick-help" class="help-topic ${className}">
      <summary>${symbol}<span>${title}</span></summary>
      <div class="help-content">${body}</div>
    </details>`;
  const archivePath = !demo && role === 'owner' ? '<b>Opciones</b> (⋯) y después <b>Archivo</b>' : '<b>Archivo</b>';
  const shield = icon('<path d="M12 3 4 6v6c0 4 4 7 8 9 4-2 8-5 8-9V6Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>');
  const external = icon('<path d="M14 4h6v6m0-6L10 14m0-9H5v14h14v-5"/>');
  modal('Manual rápido',
    '<div class="quick-help">' +
    '<p class="help-privacy">' + shield + '<span><strong>No introduzcas datos que permitan identificar a pacientes.</strong> Esta aplicación no sustituye a la historia clínica oficial.</span></p>' +
    section(navigationIcon('choose'), 'Tu primer pase', firstSteps() +
      '<p>En el móvil, mantén pulsado un icono para leer su nombre. En el ordenador, pasa el cursor por encima.</p>', 'first-reference') +
    section(navigationIcon('mine'), 'Mapa y Mis pacientes',
      '<p>Busca por cama o diagnóstico. En el móvil, abre <b>Filtros</b> y pulsa <b>Aplicar filtros</b>. Los contadores superiores muestran todo el servicio.</p>' +
      '<p>En <b>Mis pacientes</b>, cada paciente sigue en tu lista aunque cambie de cama y sale al recibir el alta. Pulsa <b>Todos</b> para salir de esa vista.</p>' +
      '<p><b>Quitar filtros</b> conserva tu selección. <b>Limpiar</b> vacía tu lista personal.</p>') +
    section(bedIcon, 'Ficha, evolución y pendientes',
      '<p>En una cama vacía, pulsa <b>Añadir paciente</b> y después <b>Guardar ficha</b>. Usa <b>Añadir cama</b> solo si falta en el mapa.</p>' +
      '<p>En <b>Pendientes</b>, añade tareas y marca las que completes. En <b>Editar ficha</b> o <b>＋&nbsp;Evolución</b>, indica si hay vigilancia especial o previsión de alta o salida de la unidad.</p>' +
      '<p><b>Guardar evolución</b> registra la nota. <b>Cerrar con borrador</b> la conserva temporalmente en esta pestaña. Al cerrar sesión se pierde.</p>' +
      '<p>Si el guardado queda sin confirmar, revisa el texto antes de cerrar. Pulsa <b>Actualizar</b> y comprueba la ficha antes de repetirlo.</p>') +
    section(transferIcon, 'Traslados, altas y archivo',
      '<p>Para un cambio interno, pulsa <b>Mover de cama</b> y elige una cama libre.</p>' +
      '<p>En <b>Traslado</b>, elige el destino y registra cada paso el día que ocurra.</p>' +
      '<ul><li>Al solicitarlo, <b>Pendiente de valoración</b>.</li><li>Cuando lo acepten, <b>Pendiente de gestión</b>.</li><li>Una vez gestionado, <b>Pendiente de traslado</b>.</li><li>Si lo rechazan, <b>Traslado denegado</b>.</li></ul>' +
      '<p>Las previsiones y los trámites de traslado mantienen la cama ocupada. <b>Confirmar alta</b> la libera y archiva la ficha.</p>' +
      '<p>Si fue un error, abre ' + archivePath + '. Pulsa <b>Recuperar alta</b>, elige una cama libre y confirma. Vuelve a seleccionar al paciente para tu lista.</p>') +
    section(reportIcon, 'Resumen, impresión y PDF',
      '<p>En <b>Resumen</b>, elige <b>Pase breve</b> o <b>Resumen completo</b>. Revisa la opción <b>Incluir</b> antes de imprimir.</p>' +
      '<ul><li><b>Mis pacientes</b> incluye tu selección completa.</li><li><b>Pacientes visibles</b> respeta los filtros y la búsqueda.</li><li><b>Todas las camas</b> incluye todos los ingresos activos.</li></ul>' +
      '<p>Puedes copiar el texto mientras se prepara el PDF. Abre <b>Documento</b> para imprimir o descargarlo.</p>') +
    section(navigationIcon('stats'), 'Actividad y estadísticas',
      '<p>Abre <b>Últimas 24 horas</b> con el reloj para revisar las novedades del servicio.</p>' +
      '<p>En <b>Estadísticas</b>, pulsa una cifra subrayada para ver los casos o el icono de información para consultar el cálculo.</p>' +
      '<p>En <b>Documento</b>, elige <b>Estadísticas</b> o <b>Informe diario</b> antes de imprimir o descargar el PDF.</p>') +
    '</div><p id="manual-status" class="report-status" role="status" aria-live="polite"></p>',
    '<a class="manual-pdf" href="./resources/Manual_Pase_de_Planta.pdf" target="_blank" rel="noopener"><span>Manual completo en PDF</span>' +
    external + '<span class="sr-only"> (se abre en otra pestaña)</span></a>' + documentMenu('manual')
  );
  for (const topic of document.querySelectorAll('.help-topic')) {
    topic.addEventListener('toggle', () => {
      if (!topic.open || !topic.isConnected) return;
      const body = topic.closest('.modalbody');
      topic.scrollIntoView({block:topic.offsetHeight > body.clientHeight ? 'start' : 'nearest'});
    });
  }
  bindReportActions({kind:'manual'}, {prefix:'manual'});
}
bindIconHints(document);
boot();









