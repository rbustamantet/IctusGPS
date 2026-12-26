import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateReportPdf } from '../src/prepare-report.js';

test('summary workers receive only the requested cases and stop after success, cancellation or failure', async t => {
  const prior = globalThis.Worker;
  t.after(() => { if (prior) globalThis.Worker = prior; else delete globalThis.Worker; });
  let worker;
  globalThis.Worker = class {
    constructor(url, options) {
      assert.equal(options.type, 'module');
      assert.match(url.pathname, /summary-worker.js$/);
      worker = this;
    }
    postMessage(data) { this.data = data; }
    terminate() { this.stopped = true; }
  };
  const selection = {kind:'summary', caseIds:['one']}, cases = [{id:'one'}];
  const census = {cases:{A:cases[0],B:{id:'two'}}};
  const run = (signal = new AbortController().signal) => generateReportPdf(selection,census,cases,true,signal);
  const first = run();
  assert.deepEqual(worker.data,{selection,cases,demo:true});
  const data = {blob:new Blob(['%PDF-']),filename:'test.pdf'};
  worker.onmessage({data});
  assert.equal(await first,data);
  assert.ok(worker.stopped);
  const controller = new AbortController();
  const next = run(controller.signal);
  controller.abort();
  await assert.rejects(next,{name:'AbortError'});
  assert.ok(worker.stopped);
  const last = run();
  worker.onerror();
  await assert.rejects(last,/No se pudo preparar/);
  assert.ok(worker.stopped);
});
