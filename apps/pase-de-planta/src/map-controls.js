import { zones } from './model.js';

export const icon = shapes => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + shapes + '</svg>';
export const transferIcon = icon('<path d="M3 7h17l-4-4m4 4-4 4M21 17H4l4 4m-4-4 4-4"/>');
const searchIcon = icon('<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>');
const filtersIcon = icon('<path d="M3 6h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="17" r="2"/>');
export const reportIcon = icon('<path d="M5 2h10l4 4v16H5z M14 2v5h5M9 12h6m-6 4h6"/>');
const plusIcon = icon('<path d="M12 4v16M4 12h16"/>');
export const refreshIcon = icon('<path d="M20 5v6h-6M4 19v-6h6M20 11a8 8 0 0 0-15-3m-1 5a8 8 0 0 0 15 3"/>');
const cargoOptions = [['all', 'Todos'], ['ictus', 'Ictus'], ['general', 'Neurología General']];

const censusIcons = {
  unit: icon('<rect x="2" y="3" width="20" height="15" rx="2.5"/><path d="M5 11h3l2-5 3.5 9 2-5H19M12 18v3m-4 0h8"/>'),
  ward: icon('<path d="M2 5v15m20 0v-7a3 3 0 0 0-3-3h-8v6M2 16h20"/><circle cx="6.5" cy="10.5" r="2.4"/>'),
  general: icon('<path d="M12 5a3 3 0 0 0-5.9-.7A4 4 0 0 0 4 11a4.5 4.5 0 0 0 1 7.5A3.6 3.6 0 0 0 12 18V5a3 3 0 0 1 5.9-.7A4 4 0 0 1 20 11a4.5 4.5 0 0 1-1 7.5A3.6 3.6 0 0 1 12 18M6 4.5Q6 7 8.5 7.5M18 4.5Q18 7 15.5 7.5M4 11l2 1m14-1-2 1M5 18.5Q5 15 8.5 15M19 18.5Q19 15 15.5 15M12 9q0 3-3 3m3-3q0 3 3 3"/>'),
  ectopic: icon('<path d="M20 10c0 5.5-8 12-8 12S4 15.5 4 10a8 8 0 1 1 16 0ZM9 10h6m-3-3v6"/>'),
};
const bookIcon = icon('<path d="M12 6C9 4 5 4 2 4.8v14C5 18 9 18 12 20c3-2 7-2 10-1.2v-14C19 4 15 4 12 6Zm0 0v14"/>');
export const calendarIcon = icon('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v5m10-5v5M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1"/>');

export function mapOverview() {
  const metric = (key, name) => `<div class="metric metric-${key}">
    <span class="metric-icon">${censusIcons[key]}</span>
    <strong id="count-${key}"></strong><small>${name}</small>
  </div>`;
  return `<div class="map-overview">
    <section class="metrics" id="metrics" aria-label="Ingresados del servicio">
      ${metric('unit', 'Unidad de Ictus')}
      ${metric('ward', 'Ictus en planta')}
      ${metric('general', 'Neurología General')}
      ${metric('ectopic', 'Ectópicos')}
    </section>
    <div class="map-reference">
      <div class="map-date" title="Fecha de actividad">${calendarIcon}<span class="sr-only">Fecha de actividad </span><time id="map-day"></time></div>
      <button id="help" type="button">${bookIcon}Manual de uso</button>
    </div>
  </div>`;
}

function areaChoices(mobile) {
  const ectopic = ([, label]) => label.startsWith('Ectópicos · ');
  const choice = ([key, label]) => '<label><input type="checkbox" data-area="' + key + '">' +
    label.replace('Ectópicos · ', '') + '</label>';
  return '<div class="area-groups">' +
    '<fieldset><legend>' + (mobile ? 'Ubicación' : 'Áreas') + '</legend>' +
    '<label><input type="checkbox" data-all-areas ' + (mobile ? '' : 'id="all-areas"') + '>Todas las áreas</label>' +
    zones.filter(z => !ectopic(z)).map(choice).join('') + '</fieldset>' +
    '<fieldset><legend>Ectópicos</legend>' + zones.filter(ectopic).map(choice).join('') + '</fieldset></div>';
}
const hideSwitch = mobile => '<label class="hide-switch"><input type="checkbox" role="switch" data-hide ' +
  (mobile ? '' : 'id="hide"') + '>' + (mobile ? 'Ocultar camas vacías' : 'Ocultar vacías') + '</label>';

const vigilanceSwitch = '<label class="hide-switch vigilance-switch">' +
  '<input type="checkbox" role="switch" data-vigilance>Vigilancia especial</label>';

export function mapControls(demo) {
  return `<section class="controls" aria-label="Filtros y acciones del mapa">
    <div class="map-tools">
      <div class="location-field"><span id="area-label">Ubicación</span>
        <button id="area-caption" aria-expanded="false" aria-controls="area-panel" aria-labelledby="area-label area-caption"></button>
      </div>
      <label class="cargo-field">Cargo<select id="cargo">${cargoOptions.map(([v,n]) =>
        '<option value="' + v + '">' + (v === 'all' ? 'Todos los cargos' : n) + '</option>').join('')}</select></label>
      <div class="bed-search"><label for="bed-search-input">Buscar<span class="sr-only"> cama o diagnóstico</span></label>
        <div>${searchIcon}<input id="bed-search-input" type="search" maxlength="180" autocomplete="off" placeholder="Cama o diagnóstico">
          <button id="bed-search-clear" aria-label="Limpiar búsqueda" title="Limpiar búsqueda" hidden>×</button></div>
      </div>
      <div class="map-switches">${hideSwitch(false)}${vigilanceSwitch}</div>
      <button id="open-filters" aria-haspopup="dialog" aria-controls="filter-sheet">${filtersIcon}Filtros</button>
      <div class="map-actions">
        <button id="allSummary">${reportIcon}Resumen</button>
        <button id="transferList" title="Pendientes de traslado">${transferIcon}Traslados</button>
        <button id="addBed" class="primary">${plusIcon}Añadir cama</button>
      </div>
    </div>
    <div id="area-panel" hidden>${areaChoices(false)}</div>
    <div id="active-filters" role="group" aria-label="Filtros activos" hidden></div>
    <small id="bed-search-count" role="status"></small>
    <div class="sync"><span id="status" role="status">${demo ? 'Demostración local' : 'Sincronizado con el servicio'}</span>
      <button id="refresh">${refreshIcon}Actualizar</button></div>
    <dialog id="filter-sheet" aria-labelledby="filter-title">
      <div class="filter-head"><h2 id="filter-title">Filtros</h2><button id="cancel-filters" aria-label="Cerrar filtros" autofocus>×</button></div>
      <div class="filter-body">
        ${areaChoices(true)}
        <fieldset class="cargo-options"><legend>Cargo</legend>
          ${cargoOptions.map(([v,n]) => '<label><input type="radio" name="map-cargo" value="' + v + '"><span>' + n + '</span></label>').join('')}
        </fieldset>
        ${vigilanceSwitch}
        ${hideSwitch(true)}
      </div>
      <div class="filter-footer"><button id="reset-filters">Restablecer</button><button id="apply-filters" class="primary">Aplicar filtros</button></div>
    </dialog>
  </section>`;
}

function setAreas(root, areas) {
  root.querySelector('[data-all-areas]').checked = !areas.length;
  root.querySelectorAll('[data-area]').forEach(input => { input.checked = areas.includes(input.dataset.area); });
}
const checkedAreas = root => Array.from(root.querySelectorAll('[data-area]:checked'), el => el.dataset.area);

// Render from the applied map state. Unconfirmed mobile edits belong only to the sheet.
export function renderMapFilters(root, { area, cargo, hide, vigilanceOnly, mode, search }, apply) {
  const find = selector => root.querySelector(selector);
  const caption = find('#area-caption'), opener = find('#open-filters');
  const input = find('#bed-search-input'), list = find('#active-filters');
  setAreas(find('#area-panel'), area);
  caption.textContent = area.length ? area.length + (area.length === 1 ? ' área' : ' áreas') : 'Todas las áreas';
  caption.classList.toggle('filtered', !!area.length);
  find('#cargo').value = cargo;
  find('#cargo').classList.toggle('filtered', cargo !== 'all');
  find('#hide').checked = hide;
  find('.map-switches [data-vigilance]').checked = vigilanceOnly;
  if (input.value !== search) input.value = search;
  const searching = !!search.trim();
  input.classList.toggle('filtered', searching);
  find('#bed-search-clear').hidden = !search;
  const active = !!area.length || cargo !== 'all' || hide || vigilanceOnly;
  opener.classList.toggle('filtered', active);
  opener.setAttribute('aria-label', active ? 'Filtros activos' : 'Filtros');

  // Refreshes and typing must not remove focus from an existing control.
  const key = JSON.stringify([area, cargo, hide, vigilanceOnly, mode, searching]);
  if (list.dataset.state === key) return;
  list.dataset.state = key;
  list.replaceChildren();
  const add = (id, label, patch, description = label) => {
    const button = root.ownerDocument.createElement('button');
    button.type = 'button';
    button.dataset.removeFilter = id;
    button.textContent = label;
    button.setAttribute('aria-label', 'Quitar filtro de ' + description);
    const index = list.childElementCount;
    button.onclick = () => {
      apply(patch);
      const next = list.children[index] || list.lastElementChild || (opener.getClientRects().length ? opener : caption);
      next.focus({preventScroll:true});
    };
    list.append(button);
    return button;
  };
  if (mode === 'mine') add('mine', 'Mis pacientes', {mode:'all'});
  for (const [id,label] of zones) {
    if (area.includes(id)) add(id, label.replace('Ectópicos · ', ''),
      {area:area.filter(key => key !== id)}, 'ubicación, ' + label);
  }
  if (cargo !== 'all') add('cargo', 'Cargo · ' + cargoOptions.find(([id]) => id === cargo)[1], {cargo:'all'});
  if (hide) add('hide', 'Solo ocupadas', {hide:false}, 'camas ocupadas');
  if (vigilanceOnly) add('vigilance', 'Vigilancia especial', {vigilanceOnly:false}, 'vigilancia especial');
  // Search already has a clear button. Avoid repeating a diagnosis outside the field.
  if (list.childElementCount + Number(searching) > 1) {
    const clear = add('all', 'Quitar filtros', {area:[],cargo:'all',hide:false,vigilanceOnly:false,mode:'all',search:''});
    clear.setAttribute('aria-label', 'Quitar todos los filtros y la búsqueda sin borrar la selección de pacientes');
  }
  list.hidden = !list.childElementCount;
}

export function bindMapControls(root, apply) {
  const find = selector => root.querySelector(selector);
  const panel = find('#area-panel'), caption = find('#area-caption'), sheet = find('#filter-sheet');
  const cargo = find('#cargo'), hide = find('#hide'), opener = find('#open-filters');
  const vigilance = find('.map-switches [data-vigilance]');
  const search = find('#bed-search-input');
  search.oninput = () => apply({search:search.value});
  find('#bed-search-clear').onclick = () => { apply({search:''}); search.focus(); };
  function applyDesktop() {
    apply({area: checkedAreas(panel), cargo: cargo.value, hide: hide.checked, vigilanceOnly: vigilance.checked});
  }
  caption.onclick = () => {
    panel.hidden = !panel.hidden;
    caption.setAttribute('aria-expanded', String(!panel.hidden));
  };
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden && !sheet.open && (panel.contains(event.target) || event.target === caption)) {
      caption.click();
      caption.focus();
    }
  });
  for (const group of [panel, sheet]) {
    group.querySelector('.area-groups').onchange = event => {
      setAreas(group, event.target.hasAttribute('data-all-areas') ? [] : checkedAreas(group));
      if (group === panel) applyDesktop();
    };
  }
  cargo.onchange = hide.onchange = vigilance.onchange = applyDesktop;
  // Mobile changes stay in the dialog until explicitly applied.
  function draft(areas, service, occupiedOnly, vigilanceOnly) {
    setAreas(sheet, areas);
    sheet.querySelectorAll('[name="map-cargo"]').forEach(radio => { radio.checked = radio.value === service; });
    sheet.querySelector('[data-hide]').checked = occupiedOnly;
    sheet.querySelector('[data-vigilance]').checked = vigilanceOnly;
  }
  opener.onclick = () => {
    draft(checkedAreas(panel), cargo.value, hide.checked, vigilance.checked);
    sheet.showModal();
    find('.filter-body').scrollTop = 0;
  };
  find('#reset-filters').onclick = () => draft([], 'all', false, false);
  find('#apply-filters').onclick = () => {
    apply({area: checkedAreas(sheet), cargo: sheet.querySelector('[name="map-cargo"]:checked').value,
      hide: sheet.querySelector('[data-hide]').checked,
      vigilanceOnly: sheet.querySelector('[data-vigilance]').checked});
    sheet.close();
  };
  find('#cancel-filters').onclick = () => sheet.close();
  sheet.onclick = event => {
    if (event.target === sheet && event.clientY < sheet.getBoundingClientRect().top) sheet.close();
  };
  const handle = find('.filter-head');
  let startY;
  handle.onpointerdown = event => {
    if (!event.isPrimary || event.target.closest('button')) return;
    startY = event.clientY;
    handle.setPointerCapture(event.pointerId);
  };
  handle.onpointercancel = () => { startY = undefined; };
  handle.onpointerup = event => {
    if (startY !== undefined && event.clientY - startY >= 55) sheet.close();
    startY = undefined;
  };
}

