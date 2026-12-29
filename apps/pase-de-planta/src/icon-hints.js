// Use the accessible name of icon-only controls, including dynamically opened dialogs.
const icons = '.round-line button, .nav-icon-button, .stats-info, .copy-evolution, #stats-back, #compare-reset, #close, #cancel-filters, #bed-search-clear';

export function bindIconHints(doc) {
  const view = doc.defaultView;
  const hint = doc.createElement('span');
  hint.className = 'icon-hint';
  hint.setAttribute('aria-hidden', 'true');
  let press, timer, dismissTimer, blocked;

  function dismiss() {
    view.clearTimeout(timer);
    view.clearTimeout(dismissTimer);
    press = null;
    hint.remove();
  }

  function show() {
    const { control } = press;
    if (!control.isConnected || !control.getClientRects().length) return dismiss();
    blocked = control;
    hint.textContent = control.getAttribute('aria-label');
    // A native dialog sits above every element in the page, regardless of z-index.
    (control.closest('dialog') || doc.body).append(hint);
    const box = control.getBoundingClientRect();
    const viewport = view.visualViewport;
    const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
    const w = viewport?.width || view.innerWidth, h = viewport?.height || view.innerHeight;
    hint.style.maxWidth = 'min(18rem, ' + (w - 16) + 'px)';
    const { width, height } = hint.getBoundingClientRect();
    const x = box.left + (box.width - width) / 2;
    const above = box.top - height - 12;
    const y = above >= top + 8 ? above : box.bottom + 12;
    hint.style.left = Math.max(left + 8, Math.min(x, left + w - width - 8)) + 'px';
    hint.style.top = Math.max(top + 8, Math.min(y, top + h - height - 8)) + 'px';
  }

  doc.addEventListener('pointerdown', event => {
    dismiss();
    if (!event.isPrimary) return;
    blocked = null;
    if (event.pointerType !== 'touch') return;
    const control = event.target.closest(icons);
    if (!control?.hasAttribute('aria-label')) return;
    press = { control, id: event.pointerId, x: event.clientX, y: event.clientY };
    timer = view.setTimeout(show, 500);
  }, true);
  doc.addEventListener('pointermove', event => {
    if (press && press.id === event.pointerId &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) dismiss();
  }, true);
  doc.addEventListener('pointerup', event => {
    if (!press || press.id !== event.pointerId) return;
    view.clearTimeout(timer);
    press = null;
    if (hint.isConnected) dismissTimer = view.setTimeout(() => {
      blocked = null;
      dismiss();
    }, 1400);
  }, true);
  doc.addEventListener('contextmenu', event => {
    if ((press?.control || blocked)?.contains(event.target) && event.pointerType !== 'mouse')
      event.preventDefault();
  }, true);
  // Some browsers synthesize a click on release. Consume only that gesture,
  // never keyboard activation (detail 0) or a new tap, even on the same button.
  doc.addEventListener('click', event => {
    if (!event.detail || !blocked?.contains(event.target)) return;
    blocked = null;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  for (const type of ['pointercancel', 'scroll', 'keydown', 'close', 'visibilitychange'])
    doc.addEventListener(type, dismiss, true);
  view.addEventListener('resize', dismiss);
  view.addEventListener('blur', dismiss);
}
