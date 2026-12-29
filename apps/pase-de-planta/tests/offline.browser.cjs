// Run after npm run build. A real Chromium service worker, storage, network loss and cold reload.
// Fake identities, sample census and test-only Edge responses. Never contact an external service.
const { chromium } = require('playwright'),
  assert = require('node:assert/strict');
const http = require('node:http'),
  path = require('node:path'),
  fs = require('node:fs');
const dist = path.resolve(__dirname, '../dist'),
  base = '/www/pase-de-planta/';
const server = http.createServer((req, res) => {
  const file = path.resolve(
    dist,
    new URL(req.url, 'http://local').pathname.slice(base.length) || 'index.html',
  );
  if (!req.url.startsWith(base) || !file.startsWith(dist + '/')) return res.writeHead(404).end();
  if (file === dist + '/config.json')
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(
      JSON.stringify({
        supabaseUrl: 'https://demo-guia.supabase.co',
        publishableKey: 'sb_publishable_fakeplaceholderforofflineuse',
      }),
    );
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  const mime = {
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.html': 'text/html',
    '.png': 'image/png',
    '.webmanifest': 'application/manifest+json',
  };
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
(async () => {
  const m = await import('../src/model.js'),
    reg = await import('../src/privacy.js'),
    ops = await import('../src/offline-operations.js');
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port,
    url = origin + base;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const photo = process.env.ROUND_SHOTS;
  try {
    for (const width of [390, 1366]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 900 },
        locale: 'es-ES',
        timezoneId: 'Europe/Madrid',
        hasTouch: width < 550,
        isMobile: width < 550,
        deviceScaleFactor: photo ? 2 : 1,
        reducedMotion: 'reduce',
      });
      const p = await ctx.newPage(),
        errors = [];
      p.setDefaultTimeout(7500);
      p.on('pageerror', (err) => errors.push(err.message));
      const u = {
        id: crypto.randomUUID(),
        email: 'example@example.invalid',
        user_metadata: { full_name: 'Profesional de prueba' },
      };
      let accepted = false, acceptedSession, signIns=0, signOuts=0, ended=0,
        drop = true,
        offline = false,
        denied = false;
      const st = { census: m.demoData().s, caseIds: [] },
        requests = new Map();
      await ctx.route('**/*', async (r) => {
        const req = r.request(),
          l = new URL(req.url()),
          reply = async (json, status = 200) => r.fulfill({ json, status }).catch(() => {});
        if (l.origin === origin) return r.continue();
        if (offline || l.hostname !== 'demo-guia.supabase.co') return r.abort();
        if (l.pathname === '/auth/v1/token') {
          signIns++;
          return reply({
            access_token: 'offline-example',
            refresh_token: 'dummy',
            token_type: 'bearer',
            expires_in: 3600,
            user: u,
          });
        }
        if (l.pathname === '/auth/v1/user') return reply(u);
        if (l.pathname === '/auth/v1/logout') { signOuts++;return reply({}); }
        if (!l.pathname.endsWith('/pase-de-planta')) return r.abort();
        const { path, body, method, query } = req.postDataJSON();
        if (path === '/api/me') return reply({ role: 'owner', userId: u.id });
        if (path === '/api/privacy/end') { ended++;accepted=false;return reply({ok:true}); }
        if (path === '/api/privacy/status') return reply({ accepted:accepted && query.privacySession===acceptedSession, version: reg.PRIVACY_NOTICE_VERSION });
        if (path === '/api/privacy/accept') {
          acceptedSession = body.privacySession;
          accepted = true;
          return reply({ accepted, version: reg.PRIVACY_NOTICE_VERSION });
        }
        if (!accepted || (query.privacySession || body.privacySession) !== acceptedSession)
          return reply({ error: 'Aviso pendiente' }, 403);
        if (path === '/api/my-census') return reply(st);
        if (path !== '/api/offline') return reply({ error: 'Ruta no esperada' }, 400);
        if (denied) return reply({ error: 'Acceso retirado' }, 403);
        if (method === 'GET')
          return reply({
            ...st,
            userId: u.id,
            name: 'Profesional de prueba',
            acceptedAt: new Date().toISOString(),
          });
        const op = body.operation;
        if (!requests.has(op.id)) {
          try {
            if (op.action === 'selection')
              st.caseIds = [...new Set([...st.caseIds, ...op.add])].filter((id) => !op.remove.includes(id));
            else st.census = ops.applyOperation(st.census, op, 'Profesional de prueba').next;
          } catch (error) {
            return reply({ error: error.message, code: 'review' }, 409);
          }
          requests.set(op.id, op);
          if (drop) {
            drop = false;
            return r.abort();
          }
        }
        return reply({ confirmed: op.id });
      });
      const click = (s) => p.locator(s).first().click(),
        fill = (s, v) => p.locator(s).fill(v);
      let pass = width === 390 ? 'Luna82Az' : 'Frase de prueba temporal 42',
        bed = '[data-open="B4UI1"]',
        note = 'Evolución local sintética';
      const shot = async (name, selector) => {
        if (photo) await p.locator(selector).screenshot({ path: photo + '/' + name + width + '.png' });
      };
      const disconnect = async (flag) => {
        offline = flag;
        await ctx.setOffline(flag);
      };
      try {
        await p.goto(url);
        await fill('#access-email', u.email);
        await fill('#access-password', 'solo-prueba-local');
        await click('#signin');
        await click('#privacy-check');
        await click('#privacy-accept');
        await p.locator('#round-start').waitFor();
        await shot('launch', '.controls');
        await shot('toolbar', '.sync');
        await click('#round-start');
        await shot('start', '#modal');
        await fill('#round-phrase', 'sinNumeros');
        await fill('#round-again', 'sinNumeros');
        await click('#round-unlock');
        await p.locator('#round-error').getByText(/letras y números/).waitFor();
        if (width === 390) {
          await fill('#round-phrase', pass);
          await fill('#round-again', 'Distinta9');
          await click('#round-unlock');
          await p.locator('#round-error').getByText(/no coinciden/).waitFor();
          await fill('#round-again', pass);
        } else {
          await click('#round-suggest');
          await click('#round-unlock');
          await p.locator('#round-error').getByText(/Confirma/).waitFor();
          await click('#round-suggest');
          assert.equal(await p.locator('#round-phrase').inputValue(), '');
          await click('#round-suggest');
          pass = await p.locator('#round-phrase').inputValue();
          assert.match(pass,/^[A-Z2-9]{12}$/);
          await click('#round-key-saved');
        }
        await click('#round-unlock');
        await p.locator('#round-lock').waitFor({ timeout: 26000 });
        await p.waitForFunction(() => navigator.serviceWorker.controller);
        await disconnect(true);
        if (width === 390) {
          const second = await ctx.newPage();
          await second.goto(url, { waitUntil: 'domcontentloaded' });
          await second.locator('#round-phrase').fill(pass);
          await second.locator('#round-unlock').click();
          await second.waitForFunction(() =>
            document.querySelector('#round-error')?.textContent.includes('otra pestaña'),
          );
          await second.close();
          await click(bed);
          await click('#evolve');
          await fill('#eform textarea', 'Borrador sintético protegido');
          await p.evaluate(() => {
            const t = Date.now();
            Date.now = () => t + 302000;
          });
          await p.locator('#round-locked').waitFor();
          await fill('#round-phrase', pass);
          await click('#round-unlock');
          await p.locator('#round-lock').waitFor();
          await click(bed);
          await click('#evolve');
          assert.equal(await p.locator('#eform textarea').inputValue(), 'Borrador sintético protegido');
          await click('#draft-discard');
          await click('#leave-editor');
          await click('#close');
        }
        assert(await p.locator('#stats').isDisabled());
        assert(await p.locator('#addBed').isDisabled());
        await click(bed);
        assert(await p.locator('#move').isDisabled());
        await click('#evolve');
        await fill('#eform textarea', note);
        await click('#eform [name=vigilance]');
        await click('#esave');
        await p.locator('.round-pending').first().waitFor();
        await click(bed);
        await click('#task-panel summary');
        await fill('#task-text', 'Pendiente ficticio');
        await click('#task-add-form button');
        await p.locator('.task-row').filter({ hasText: 'Pendiente ficticio' }).locator('input').check();
        await p
          .locator('#completed-tasks .task-row')
          .filter({ hasText: 'Pendiente ficticio' })
          .waitFor({ state: 'attached' });
        const press = async (target) => width < 550 ? target.tap() : target.click();
        for (const completed of [false, true]) {
          const label = completed ? 'Retirar completada' : 'Retirar abierta';
          await fill('#task-text', label);
          await click('#task-add-form button');
          const row = p.locator('.task-row').filter({ hasText: label });
          if (completed) {
            await row.locator('input').check();
            await p.locator('#completed-tasks .task-row').filter({hasText: label}).waitFor({state:'attached'});
            await click('#completed-tasks summary');
            await shot('tasks','#task-panel');
          }
          await press(row.locator('[data-remove-task]'));
          await click('#keep-editing');
          assert(await row.isVisible());
          await press(row.locator('[data-remove-task]'));
          await click('#leave-editor');
          await row.waitFor({state:'detached'});
        }
        await press(p.locator('#transferOpen'));
        await p.locator('#transfer-destination').selectOption('axarquia');
        for (const stage of ['accepted', 'managed']) {
          await press(p.locator('[data-stage="'+stage+'"]'));
          await p.locator('[data-stage="'+stage+'"]:disabled').waitFor();
        }
        await shot('transfer','#modal');
        await click('#close');
        await press(p.locator('#transferList'));
        await p.locator('[data-trans="B4UI1"]').waitFor();
        await click('#close');
        await click('#selectBeds');
        await click('.checkboxgrid input');
        await click('#save');
        await p.waitForFunction(() =>
          document.querySelector('#round-state')?.textContent.includes('11 cambios'),
        );
        assert.equal(requests.size, 0);
        await shot('offline', '.controls');
        await shot('pending', '.round-line');
        await shot('card', '.bed.watch-active');
        await click('#logout');
        await p.locator('#round-stay').waitFor();
        await click('#round-stay');
        assert(
          !(await p.evaluate((text) => JSON.stringify([localStorage, sessionStorage]).includes(text), note)),
        );
        assert(
          await p.evaluate(async () => {
            const read = (req) =>
              new Promise((resolve, reject) => {
                req.onsuccess = () => resolve(req.result);
                req.onerror = reject;
              });
            const db = await read(indexedDB.open('pdp-round-v1'));
            const encrypted = await read(db.transaction('vault').objectStore('vault').get('active'));
            db.close();
            return (
              Object.keys(encrypted).sort().join(',') === 'bytes,iv,localKey,salt,version' &&
              encrypted.localKey.extractable === false && encrypted.localKey.algorithm.name === 'HMAC' &&
              encrypted.bytes.byteLength > 1000
            );
          }),
        );
        assert(
          await p.evaluate(async () => {
            for (const key of await caches.keys())
              for (const req of await (await caches.open(key)).keys())
                if (!req.url.startsWith(location.origin + location.pathname) || req.url.includes('functions'))
                  return false;
            return true;
          }),
        );
        // Reopening an installed app can start a new tab without the old sessionStorage.
        if (width === 390) await p.evaluate(()=>sessionStorage.removeItem('pase_privacy_session_v1'));
        await p.reload({ waitUntil: 'domcontentloaded' });
        await p.locator('#round-locked').waitFor();
        await shot('lock', '#round-locked');
        assert(
          !(await p
            .locator('body')
            .innerText()
            .then((x) => x.includes(note))),
        );
        await fill('#round-phrase', 'contraseña equivocada');
        await click('#round-unlock');
        await p.waitForFunction(() =>
          document.querySelector('#round-error')?.textContent.includes('No se pudo'),
        );
        await fill('#round-phrase', pass);
        await click('#round-unlock');
        await p.locator('#round-lock').waitFor();
        await click(bed);
        assert((await p.locator('#modal').innerText()).includes(note));
        await click('#close');
        const id = st.census.cases.B4UI1.id;
        st.census = m.change(
          st.census,
          { action: 'move', bed: 'B4UI1', caseId: id, target: 'B4UI2' },
          'Otro',
        ).next;
        st.census = m.change(
          st.census,
          { action: 'admit', bed: 'B4UI1', case: { admission: m.date(), diagnosis: 'OTRO INGRESO' } },
          'Otro',
        ).next;
        await disconnect(false);
        await p.waitForFunction(() =>
          document.querySelector('#round-state')?.textContent.includes('Sin confirmar'),
        );
        await click('#refresh');
        await p.waitForFunction(() =>
          document.querySelector('#round-state')?.textContent.startsWith('Sincronizado'),
        );
        assert.equal(st.census.cases.B4UI1.evolutions.length, 0);
        const moved = st.census.cases.B4UI2;
        assert.equal(moved.evolutions.filter((n) => n.text === note).length, 1);
        assert(moved.vigilance);
        assert(moved.tasks.find((t) => t.text === 'Pendiente ficticio').done);
        assert.deepEqual(st.caseIds, [id]);
        assert.equal(requests.size, 11);
        assert.equal(moved.transfer,'managed');
        assert.equal(moved.destinationCode,'axarquia');
        assert.equal(moved.tasks.filter(t => t.text.startsWith('Retirar')).length,0);
        assert.equal(moved.transferEvents.filter(t=>t.stage==='managed').length,1);
        await shot('done', '.controls');
        await shot('synced', '.round-line');
        for (const w of [320,360,390,412,480,768,820,821,1366]) {
          await p.setViewportSize({width:w,height:900});
          const bounds = await p.locator('.sync').evaluate(el => ({
            height:el.offsetHeight,overflow:el.scrollWidth-el.clientWidth,
            min:Math.min(...Array.from(el.querySelectorAll('button:not([hidden])'),b=>b.offsetHeight))
          }));
          assert(bounds.overflow<=1 && bounds.min>=44 && bounds.height<=52,JSON.stringify({w,...bounds}));
        }
        await p.setViewportSize({width,height:900});
        await disconnect(true);
        await click('[data-open="B4UI2"]');
        await click('#evolve');
        await fill('#eform textarea', 'Texto para revisión');
        await click('#esave');
        await p.locator('.round-pending').first().waitFor();
        st.census = m.change(st.census, { action: 'discharge', bed: 'B4UI2', caseId: id }, 'Otro').next;
        st.caseIds = [];
        await disconnect(false);
        await p.locator('#round-review').waitFor();
        await shot('conflict', '.round-line');
        await click('#round-review');
        await shot('review', '#modal');
        assert((await p.locator('#modal').innerText()).includes('Texto para revisión'));
        await click('[data-review-done]');
        await shot('discard','#modal');
        await click('#review-confirm');
        await p.locator('#modal').waitFor({ state: 'hidden' });
        await click('#round-end');
        await shot('finish', '#modal');
        assert.equal(await p.locator('#round-confirm').innerText(),'Finalizar y volver al mapa');
        if (width === 390) {
          await disconnect(true);
          await click('#round-confirm');
          await p.getByText('La copia sigue guardada.',{exact:false}).waitFor();
          await disconnect(false);
        }
        let navigated = false;
        const mark = () => { navigated = true; };
        p.on('framenavigated',mark);
        await click('#round-confirm');
        await p.locator('#round-start').waitFor();
        p.off('framenavigated',mark);
        assert.equal(navigated,false);
        assert.equal(await p.locator('#round-start').getAttribute('aria-label'), 'Pase sin conexión');
        assert.equal(await p.locator('#stats').isEnabled(), true);
        assert.equal(await p.locator('#team').count(),1);
        assert.equal(await p.locator('#access-password,#privacy-check,#round-locked').count(),0);
        assert.equal(await p.evaluate(()=>JSON.parse(sessionStorage.getItem('pase_privacy_session_v1')).sessionId),acceptedSession);
        assert.deepEqual([signIns,signOuts,ended],[1,0,0]);
        await click('#round-start');
        pass = 'PaseNuevo39';
        await fill('#round-phrase',pass);
        await fill('#round-again',pass);
        await click('#round-unlock');
        await p.locator('#round-lock').waitFor();
        if (width === 390) {
          await click('#logout');
          assert.equal(await p.locator('#round-confirm').innerText(),'Finalizar y cerrar sesión');
          await click('#round-confirm');
          await p.locator('#access-password').waitFor();
          await p.waitForFunction(()=>!localStorage.getItem('pase-de-planta-auth-v1'));
          assert.deepEqual([signIns,signOuts,ended],[1,1,1]);
          assert.equal(await p.locator('.bed').count(),0);
        } else {
          await click('#round-end');
          denied = true;
          await click('#round-confirm');
          await p.locator('#round-locked').waitFor();
          await disconnect(true);
          await fill('#round-phrase', pass);
          await click('#round-unlock');
          await p.waitForFunction(() =>
            document.querySelector('#round-error')?.textContent.includes('Identifícate'),
          );
          assert.equal(await p.locator('.bed').count(), 0);
          denied = false;
          await disconnect(false);
          await click('#round-live');
          await fill('#access-email', u.email);
          await fill('#access-password', 'solo-prueba-local');
          await click('#signin');
          await click('#privacy-check');
          await click('#privacy-accept');
          await click('#round-start');
          await fill('#round-phrase', pass);
          await click('#round-unlock');
          await p.locator('#round-lock').waitFor();
          await click('#round-lock');
          await p.locator('#round-locked').waitFor();
        }
        assert.deepEqual(errors, []);
        console.log(width, 'OK');
      } catch (e) {
        console.error(
          errors,
          await p
            .locator('body')
            .innerText({ timeout: 1000 })
            .then((s) => s.slice(-460))
            .catch(() => ''),
        );
        throw e;
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
  }
})()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => server.close());
