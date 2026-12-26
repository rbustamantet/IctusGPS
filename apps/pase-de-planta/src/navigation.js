// Same-document navigation: Back/Forward never re-authenticate between these views.
export function createPageNavigation({ history, events, canNavigate, renderMap, renderStatistics, url }) {
  let restoring = false;
  let returnToList = null, returnToIndicator = null, closingCase = false;
  const view = () => history.state?.paseDePlanta?.view === 'statistics' ? 'statistics' : 'map';
  const state = page => ({ ...history.state, paseDePlanta: { view: page } });
  function rendered(page) {
    if (restoring) return;
    if (page === 'statistics') {
      if (view() === 'statistics') return; // Data refreshes must not add history entries.
      history.replaceState(state('map'), '', url());
      history.pushState(state('statistics'), '', url());
    } else {
      returnToList = returnToIndicator = null;
      closingCase = false;
      history.replaceState(state('map'), '', url());
    }
  }
  function openStatisticsList(onReturn) {
    if (!canNavigate() || view() !== 'statistics' || returnToList || returnToIndicator) return false;
    const entry = state('statistics');
    entry.paseDePlanta.listOpen = true;
    history.pushState(entry, '', url());
    returnToIndicator = onReturn;
    return true;
  }
  function openStatisticsCase(onReturn) {
    if (!canNavigate() || view() !== 'statistics' || returnToList || closingCase) return false;
    // Keep the patient and scroll position out of URLs and browser history.
    const entry = state('statistics');
    entry.paseDePlanta.caseOpen = true;
    history.pushState(entry, '', url());
    returnToList = onReturn;
    return true;
  }
  function closeStatisticsCase() {
    if (!returnToList && !returnToIndicator) return false;
    if (!closingCase) {
      closingCase = true;
      history.back();
    }
    return true;
  }
  function restore() {
    if (!canNavigate()) return;
    // A reload or Forward cannot recreate a case from the anonymous marker.
    if (history.state?.paseDePlanta?.caseOpen) {
      if (!returnToList) history.back();
      return;
    }
    closingCase = false;
    if (history.state?.paseDePlanta?.listOpen) {
      if (!returnToIndicator) { history.back(); return; }
      const finish = returnToList;
      returnToList = null;
      finish?.();
      return;
    }
    const finish = returnToIndicator || returnToList;
    returnToIndicator = returnToList = null;
    if (finish && view() === 'statistics') {
      finish();
      return;
    }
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
  return { rendered, restore, backToMap, openStatisticsList, openStatisticsCase, closeStatisticsCase };
}
