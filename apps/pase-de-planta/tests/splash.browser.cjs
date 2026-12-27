// Serve the repository root on 127.0.0.1:8745, as in revision38.browser.cjs.
const { chromium } = require('playwright'),
  assert = require('node:assert/strict');
const url = 'http://127.0.0.1:8745/www/pase-de-planta/';
const start = async (browser, width, height, motion = 'no-preference', delay = 0) => {
  const p = await browser.newPage({
    viewport: { width, height },
    isMobile: width < 550,
    hasTouch: width < 550,
    reducedMotion: motion,
    locale: 'es-ES',
  });
  p.setDefaultTimeout(4800);
  p.err = [];
  p.on('pageerror', (e) => p.err.push(e.message));
  await p.route('**/*', async (r) => {
    const u = new URL(r.request().url());
    if (u.origin !== 'http://127.0.0.1:8745') return r.abort();
    if (!u.pathname.endsWith('/config.json')) return r.continue();
    if (delay) await new Promise((r) => setTimeout(r, delay));
    return r.fulfill({
      json: {
        supabaseUrl: 'https://demo-guia.supabase.co',
        publishableKey: 'sb_publishable_fakeplaceholderforofflineuse',
      },
    });
  });
  return p;
};
async function run() {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    for (const [w, h] of [
      [390, 844],
      [1366, 800],
      [320, 568],
      [844, 390],
      [768, 1024],
    ]) {
      const p = await start(b, w, h);
      await p.goto(url);
      await p.locator('#access-form').waitFor({ state: 'visible' });
      const info = await p.evaluate(() => {
        const el = document.querySelector('#pdp-splash');
        const r = el.querySelector('.pdp-mark').getBoundingClientRect();
        return [
          getComputedStyle(el).animationDuration,
          getComputedStyle(el.querySelector('.pdp-mark')).animationDuration,
          el.querySelector('img').naturalWidth,
          r.x >= 0 && r.right <= innerWidth && r.y >= 0 && r.bottom <= innerHeight,
          document.documentElement.scrollWidth <= innerWidth,
        ];
      });
      assert.deepEqual(info, ['2s', '2s', 192, true, true]);
      await p.waitForFunction(() => {
        const mark = document.querySelector('#pdp-splash .pdp-mark');
        return mark?.getAnimations()[0]?.currentTime >= 1300 && getComputedStyle(mark).opacity === '1';
      }, null, { timeout: 2000 });
      await p.locator('#pdp-splash').waitFor({ state: 'detached', timeout: 1300 });
      assert.equal(await p.locator('#access-email').isVisible(), true);
      await p.reload();
      assert.equal(await p.locator('#pdp-splash').count(), 0);
      await p.locator('#toggle-account').click();
      await p.locator('#access-name').waitFor();
      assert.deepEqual(p.err, []);
      await p.close();
      console.log(w, 'OK');
    }
    for (const [type, ending] of [
      ['reduce', ''],
      ['confirm', '?code=example'],
      ['recovery', '?recovery=1'],
      ['hash', '#demo'],
      ['delay', ''],
      ['skip', ''],
      ['keyboard', ''],
    ]) {
      const p = await start(
        b,
        390,
        844,
        type === 'reduce' ? 'reduce' : 'no-preference',
        type === 'delay' ? 2500 : 0,
      );
      await p.goto(url + ending, { waitUntil: 'domcontentloaded' });
      if (type === 'delay') {
        await p.locator('#pdp-splash').waitFor({ state: 'detached' });
        await p.locator('#access-form').waitFor();
      }
      if (type === 'skip') {
        await p.touchscreen.tap(188, 397);
        await p.locator('#pdp-splash').waitFor({ state: 'detached', timeout: 300 });
      }
      if (type === 'keyboard') {
        await p.locator('#access-email').focus();
        assert.equal(await p.locator('#access-email').evaluate((el) => document.activeElement === el), true);
      }
      assert.equal(await p.locator('#pdp-splash').count(), 0);
      assert.deepEqual(p.err, []);
      console.log(type, 'OK');
      await p.close();
    }
  } finally {
    await b.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exit(1);
});
