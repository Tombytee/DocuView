'use strict';
// CI-only self test. Active ONLY when DOCUVIEW_SMOKE is set (never in normal use).
// It opens every file in DOCUVIEW_SMOKE_DIR in the real app window and checks that each one renders,
// then exits with code 0 (all good) or 1 (something failed). Used by the Linux job of the release workflow.
const fs = require('fs');
const path = require('path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs inside the renderer. 'wait' = still working, 'ok' = rendered, 'fail:<why>' = error card or empty view.
const CHECK = `(() => {
  const doc = document.querySelector('#view-doc'), viewer = document.querySelector('#viewer'), loader = document.querySelector('#loader');
  if (!doc || doc.hidden || !loader || !loader.hidden) return 'wait';
  if (viewer.querySelector('.error-card')) return 'fail:' + viewer.querySelector('.error-card').innerText.replace(/\\s+/g, ' ').slice(0, 160);
  const has = viewer.querySelector('canvas, img, table, iframe, svg') || viewer.innerText.trim().length > 0;
  return has ? 'ok' : 'wait';
})()`;

async function openAndCheck(win, file, timeoutMs) {
  win.webContents.send('open-path', file);
  await sleep(300);
  const t0 = Date.now();
  let last = 'wait';
  while (Date.now() - t0 < timeoutMs) {
    last = await win.webContents.executeJavaScript(CHECK).catch((e) => 'fail:' + e.message);
    if (last === 'ok' || last.startsWith('fail:')) return last;
    await sleep(250);
  }
  return 'fail:timeout (' + last + ')';
}

async function run(win, app) {
  const failures = [];
  const log = (m) => console.log('[smoke] ' + m);
  try {
    const dir = process.env.DOCUVIEW_SMOKE_DIR;
    const boot = await win.webContents.executeJavaScript(
      "({ api: typeof window.api === 'object', platform: window.api && window.api.platform, home: !!document.querySelector('#view-home'), version: window.api && window.api.appVersion })");
    log('startup ' + JSON.stringify(boot) + ' packaged=' + app.isPackaged + ' platform=' + process.platform + ' appimage=' + !!process.env.APPIMAGE);
    if (!boot.api || !boot.home) failures.push('renderer did not start');
    if (dir) {
      for (const f of fs.readdirSync(dir).sort()) {
        const full = path.join(dir, f);
        if (!fs.statSync(full).isFile()) continue;
        const r = await openAndCheck(win, full, 25000);
        log((r === 'ok' ? 'PASS ' : 'FAIL ') + f + (r === 'ok' ? '' : ' -> ' + r));
        if (r !== 'ok') failures.push(f + ': ' + r);
      }
    }
  } catch (e) {
    failures.push('smoke crashed: ' + (e && e.message));
  }
  log(failures.length ? 'FAILED: ' + failures.join(' | ') : 'ALL PASSED');
  app.exit(failures.length ? 1 : 0);
}

module.exports = { run, CHECK };
