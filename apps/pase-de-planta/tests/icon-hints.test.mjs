import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { bindIconHints } from '../src/icon-hints.js';

function setup(t) {
  const { window } = new JSDOM('<body></body>');
  t.after(() => window.close());
  const doc = window.document;
  t.mock.timers.enable({ apis: ['setTimeout'] });
  window.setTimeout = setTimeout;
  window.clearTimeout = clearTimeout;
  bindIconHints(doc);
  doc.body.innerHTML = '<button class="nav-icon-button" aria-label="Últimas 24 horas"><svg></svg></button>' +
    '<details><summary class="nav-icon-button" aria-label="Opciones"></summary></details>' +
    '<dialog open><button id="close" aria-label="Cerrar">×</button></dialog>';
  window.innerWidth = 360;
  window.HTMLElement.prototype.getClientRects = () => [{}];
  window.HTMLElement.prototype.getBoundingClientRect = function() {
    return this.className === 'icon-hint' ? {width:140, height:36} :
      {left:312, width:48, top:6, bottom:54};
  };
  const send = (target, type, options) => target.dispatchEvent(new window.PointerEvent(type, {
    bubbles:true, cancelable:true, pointerId:1, pointerType:'touch', isPrimary:true, detail:1, ...options,
  }));
  const hint = () => doc.querySelector('.icon-hint');
  return { doc, send, hint, tick: ms => t.mock.timers.tick(ms) };
}

test('holding the SVG reveals the name and consumes release, never the next tap', t => {
  const { doc, send, hint, tick } = setup(t);
  const target = doc.querySelector('svg');
  let actions = 0;
  target.parentNode.onclick = () => actions++;
  send(target,'pointerdown');
  tick(499);
  assert.equal(hint(), null);
  tick(1);
  assert.equal(hint().textContent, 'Últimas 24 horas');
  assert.equal(hint().style.left, '212px');
  assert.equal(hint().style.top, '66px');
  assert.equal(send(target,'contextmenu'), false);
  send(target,'pointerup');
  assert.equal(send(target,'click'), false);
  assert.equal(actions, 0);
  tick(500);
  assert.ok(hint());
  send(target,'pointerdown');
  assert.equal(hint(), null);
  send(target,'pointerup');
  send(target,'click');
  tick(600);
  assert.equal(actions, 1);
  assert.equal(hint(), null);
});

test('long touch keeps the menu closed and labels dialog controls inside the dialog', t => {
  const { doc, send, hint, tick } = setup(t);
  const menu = doc.querySelector('summary');
  send(menu,'pointerdown');
  tick(550);
  assert.equal(hint().textContent,'Opciones');
  send(menu,'pointerup');
  send(menu,'click');
  assert.equal(menu.parentNode.open,false);
  tick(1400);
  assert.equal(hint(),null);
  const close = doc.querySelector('#close');
  send(close,'pointerdown');
  tick(550);
  assert.equal(hint().parentNode,close.parentNode);
  assert.equal(hint().textContent,'Cerrar');
  send(close,'pointerup');
  let activated = false;
  close.onclick = () => { activated = true; };
  send(close,'click',{detail:0});
  assert.ok(activated);
});

test('drag, scroll, interrupted gestures, removed icons and mouse presses do not open a label', t => {
  const { doc, send, hint, tick } = setup(t);
  const target = doc.querySelector('button');
  for (const type of ['pointermove','pointercancel','scroll','pointerup']) {
    send(target,'pointerdown');
    assert.ok(send(target,type,{clientY:20}));
    tick(600);
    assert.equal(hint(),null);
  }
  send(target,'pointerdown',{pointerType:'mouse'});
  tick(600);
  assert.equal(hint(),null);
  assert.ok(send(target,'contextmenu',{pointerType:'mouse'}));
  send(target,'pointerdown');
  target.remove();
  tick(600);
  assert.equal(hint(),null);
});
