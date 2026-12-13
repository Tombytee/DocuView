'use strict';
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const { createUpdater, cmpVersion } = require('../src/main/updater.js');

function setup({ supported = true, announce = true, version = '1.4.1', saved = {}, behaviour } = {}) {
  const sent = [];
  const handlers = {};
  const files = { 'state.json': { ...saved } };
  const timeouts = [];
  const intervals = [];
  const au = new EventEmitter();
  au.calls = 0;
  au.checkForUpdates = async () => { au.calls++; return behaviour ? behaviour(au) : { downloadPromise: null }; };
  let loaded = 0;
  const u = createUpdater({
    app: { getVersion: () => version },
    ipcMain: { handle: (n, fn) => { handlers[n] = fn; } },
    loadAutoUpdater: () => { loaded++; return au; },
    getWindow: () => ({ isDestroyed: () => false, webContents: { send: (c, p) => sent.push([c, p]) } }),
    readJson: (n, fb) => (files[n] ? JSON.parse(JSON.stringify(files[n])) : fb),
    writeJson: (n, d) => { files[n] = d; },
    supported, announce,
    timers: { setTimeout: (fn, ms) => { timeouts.push({ fn, ms }); return {}; }, setInterval: (fn, ms) => { intervals.push({ fn, ms }); return {}; } },
  });
  return { u, au, sent, handlers, files, timeouts, intervals, loaded: () => loaded };
}
const statuses = (sent) => sent.filter((s) => s[0] === 'update:status').map((s) => s[1].status);

(async () => {
  // version compare
  assert.equal(cmpVersion('1.4.1', '1.4.0'), 1);
  assert.equal(cmpVersion('1.10.0', '1.9.9'), 1);
  assert.equal(cmpVersion('1.4.0', '1.4.0'), 0);
  assert.equal(cmpVersion('1.3.0', '1.4.0'), -1);

  // 1. unsupported (portable / dev): never loads electron-updater, never errors
  {
    const t = setup({ supported: false });
    t.u.start();
    const r = await t.u.check(true);
    assert.equal(r.status, 'unsupported');
    assert.equal(t.loaded(), 0);
    assert.equal(t.timeouts.length, 0);
    assert.equal((await t.handlers['update:check']()).status, 'unsupported');
  }

  // 2. start schedules a first check (15s) and a periodic check (4h)
  {
    const t = setup();
    t.u.start(); t.u.start(); // second start is ignored
    assert.equal(t.timeouts.length, 1); assert.equal(t.timeouts[0].ms, 15000);
    assert.equal(t.intervals.length, 1); assert.equal(t.intervals[0].ms, 4 * 3600 * 1000);
    assert.equal(t.au.autoDownload, undefined, 'electron-updater is loaded lazily');
  }

  // 3. full silent flow: available -> downloading -> ready; later checks do nothing (no re-download)
  {
    const t = setup({
      behaviour: (au) => {
        au.emit('checking-for-update');
        au.emit('update-available', { version: '1.5.0' });
        au.emit('download-progress', { percent: 42.4 });
        au.emit('update-downloaded', { version: '1.5.0' });
        return { downloadPromise: Promise.resolve() };
      },
    });
    t.u.start();
    const r = await t.u.check(false);
    assert.equal(t.au.autoDownload, true); assert.equal(t.au.autoInstallOnAppQuit, true);
    assert.equal(t.au.allowDowngrade, false);
    assert.equal(r.status, 'ready'); assert.equal(r.version, '1.5.0');
    assert.ok(statuses(t.sent).includes('downloading'));
    await t.u.check(true); await t.u.check(false);
    assert.equal(t.au.calls, 1, 'must not check/download again once staged');
    assert.equal(typeof t.au.quitAndInstall, 'undefined');
  }

  // 4. up to date
  {
    const t = setup({ behaviour: (au) => { au.emit('checking-for-update'); au.emit('update-not-available', {}); return {}; } });
    t.u.start();
    assert.equal((await t.handlers['update:check']()).status, 'uptodate');
  }

  // 5. only one process at a time
  {
    let release;
    const t = setup({ behaviour: () => new Promise((res) => { release = () => res({}); }) });
    t.u.start();
    const p1 = t.u.check(false); const p2 = t.u.check(true);
    release(); await p1; await p2;
    assert.equal(t.au.calls, 1);
  }

  // 6. network failure: background check retries with back-off, manual does not
  {
    const t = setup({ behaviour: () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); } });
    t.u.start();
    const before = t.timeouts.length;
    const r = await t.u.check(false);
    assert.equal(r.status, 'error');
    assert.equal(t.timeouts.length, before + 1); assert.equal(t.timeouts[before].ms, 60000);
    await t.u.check(false); await t.u.check(false); await t.u.check(false); await t.u.check(false);
    assert.ok(t.timeouts.length - before <= 3, 'at most 3 retries');
    const t2 = setup({ behaviour: () => { throw new Error('x'); } });
    t2.u.start();
    const b2 = t2.timeouts.length;
    await t2.u.check(true);
    assert.equal(t2.timeouts.length, b2, 'manual check does not schedule retries');
  }

  // 7. interrupted download: the failing downloadPromise is handled, a later check can try again
  {
    let n = 0;
    const t = setup({ behaviour: (au) => {
      n++; au.emit('update-available', { version: '1.5.0' });
      return { downloadPromise: n === 1 ? Promise.reject(new Error('connection reset')) : Promise.resolve() };
    } });
    t.u.start();
    await t.u.check(true);
    await new Promise((r) => setImmediate(r));
    assert.equal(t.u.getState().status, 'error');
    await t.u.check(true);
    assert.equal(t.au.calls, 2);
  }

  // 8. "DocuView is Updated!" notice: only after a real upgrade, only once
  {
    const t = setup({ version: '1.5.0', saved: { lastVersion: '1.4.0' } });
    t.u.announceIfUpdated();
    assert.equal(t.timeouts.length, 1);
    t.timeouts[0].fn();
    assert.deepStrictEqual(t.sent.filter((s) => s[0] === 'update:installed').map((s) => s[1].version), ['1.5.0']);
    assert.equal(t.files['state.json'].lastVersion, '1.5.0');
    const again = setup({ version: '1.5.0', saved: t.files['state.json'] });
    again.u.announceIfUpdated();
    assert.equal(again.timeouts.length, 0, 'not shown a second time');
    const first = setup({ version: '1.5.0', saved: {} });
    first.u.announceIfUpdated();
    assert.equal(first.timeouts.length, 0, 'fresh install: no notice');
    assert.equal(first.files['state.json'].lastVersion, '1.5.0');
    const down = setup({ version: '1.3.0', saved: { lastVersion: '1.4.0' } });
    down.u.announceIfUpdated();
    assert.equal(down.timeouts.length, 0, 'downgrade: no notice');
    const dev = setup({ announce: false, version: '1.5.0', saved: { lastVersion: '1.4.0' } });
    dev.u.announceIfUpdated();
    assert.equal(dev.timeouts.length, 0, 'development mode: no notice');
  }

  // 9. "Install update": only after the update is staged, only once, and only when the user asks
  {
    const t = setup({
      behaviour: (au) => { au.emit('update-available', { version: '1.5.0' }); au.emit('update-downloaded', { version: '1.5.0' }); return { downloadPromise: Promise.resolve() }; },
    });
    t.u.start();
    assert.equal(t.handlers['update:install'] !== undefined, true, 'install channel registered');
    assert.equal(t.u.install(), false, 'nothing staged yet: refused');
    await t.u.check(true);
    t.au.installArgs = [];
    t.au.quitAndInstall = (...a) => { t.au.installArgs.push(a); };
    assert.equal(t.au.installArgs.length, 0, 'staging an update never closes the app');
    const before = t.timeouts.length;
    assert.equal(await t.handlers['update:install'](), true);
    assert.equal(t.u.getState().status, 'installing');
    assert.equal(t.u.install(), false, 'second click ignored');
    t.timeouts[before].fn();
    assert.deepStrictEqual(t.au.installArgs, [[true, true]], 'silent install, then relaunch');
    t.au.emit('error', new Error('late')); t.au.emit('update-not-available', {});
    assert.equal(t.u.getState().status, 'installing', 'later events do not overwrite it');
    assert.equal((await t.u.check(true)).status, 'installing');
  }
  {
    const t = setup({ behaviour: (au) => { au.emit('update-downloaded', { version: '1.5.0' }); return {}; } });
    t.u.start(); await t.u.check(true);
    t.au.quitAndInstall = () => { throw new Error('boom'); };
    const before = t.timeouts.length;
    t.u.install(); t.timeouts[before].fn();
    assert.equal(t.u.getState().status, 'ready', 'failed install goes back to ready (still installs on quit)');
    assert.equal(t.u.install(), true, 'can try again');
  }
  {
    const t = setup({ supported: false }); t.u.start();
    assert.equal(t.u.install(), false, 'portable/dev: no install');
  }

  console.log('UPDATER TESTS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
