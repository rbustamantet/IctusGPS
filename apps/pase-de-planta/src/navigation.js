// Same-document navigation: Back/Forward never re-authenticate between these views.
export function createPageNavigation({ history, events, canNavigate, renderMap, renderStatistics, url }) {
  let restoring = false;
  const view = () => history.state?.paseDePlanta?.view === 'statistics' ? 'statistics' : 'map';
  const state = page => ({ ...history.state, paseDePlanta: { view: page } });
  function rendered(page) {
    if (restoring) return;
    if (page === 'statistics') {
      if (view() === 'statistics') return; // Data refreshes must not add history entries.
      history.replaceState(state('map'), '', url());
      history.pushState(state('statistics'), '', url());
    } else history.replaceState(state('map'), '', url());
  }
  function restore() {
    if (!canNavigate()) return;
    restoring = true;
    try { if (view() === 'statistics') renderStatistics(); else renderMap(); }
    finally { restoring = false; }
  }
  function backToMap() {
    if (!canNavigate()) return;
    if (view() === 'statistics') history.back();
    else renderMap();
  }
  events.addEventListener('popstate', restore);
  return { rendered, restore, backToMap };
}
