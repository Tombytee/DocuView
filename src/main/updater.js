'use strict';
// Silent background updater for the installed Windows (NSIS) build and the Linux AppImage.
//
// Flow: check shortly after start and every 4 hours -> download silently (electron-updater verifies the
// SHA-512 from latest.yml) -> the update is installed silently when the user closes DocuView.
// We NEVER call quitAndInstall(), so the app is never closed while the user is working.
//
// All Electron / electron-updater objects are injected, so the logic can be unit-tested (tests/updater.test.cjs).

const CHECK_DELAY_MS = 15 * 1000;
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;
const RETRY_MS = [60 * 1000, 5 * 60 * 1000, 15 * 60 * 1000];
const NOTICE_DELAY_MS = 1200;

function cmpVersion(a, b) {
  const pa = String(a).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/**
 * Where can DocuView update itself?
 *  - Windows: the installed (NSIS) build. Not the portable .exe, not a dev run.
 *  - Linux: the AppImage (it replaces itself). A .deb needs root to install, so it is updated by hand.
 */
function isUpdateSupported({ isPackaged, platform, env = {} }) {
  if (!isPackaged) return false;
  if (platform === 'win32') return !env.PORTABLE_EXECUTABLE_FILE;
  if (platform === 'linux') return !!env.APPIMAGE;
  return false;
}

function createUpdater(deps) {
  const {
    app, ipcMain, loadAutoUpdater, getWindow, readJson, writeJson,
    supported, announce, log = () => {}, timers = globalThis,
  } = deps;

  let state = { status: supported ? 'idle' : 'unsupported', version: null, percent: 0, message: '' };
  let au = null;
  let busy = false;
  let retry = 0;
  let started = false;

  function send(channel, payload) {
    const w = getWindow();
    if (w && !w.isDestroyed()) w.webContents.send(channel, payload);
  }
  function publish(patch) {
    state = { ...state, ...patch };
    send('update:status', state);
  }

  function ensure() {
    if (au || !supported) return au;
    au = loadAutoUpdater();
    au.autoDownload = true;           // download silently
    au.autoInstallOnAppQuit = true;   // install silently when the user closes the app
    au.allowDowngrade = false;
    au.allowPrerelease = false;
    au.disableWebInstaller = true;
    au.logger = { info: log, warn: log, error: log, debug() {} };

    au.on('checking-for-update', () => { if (state.status !== 'ready') publish({ status: 'checking', message: '' }); });
    au.on('update-available', (info) => { if (state.status !== 'ready') publish({ status: 'downloading', version: info.version, percent: 0 }); });
    au.on('download-progress', (p) => publish({ status: 'downloading', percent: Math.round(p.percent || 0) }));
    au.on('update-not-available', () => { if (state.status !== 'ready') publish({ status: 'uptodate', version: null, percent: 0 }); });
    au.on('update-downloaded', (info) => { retry = 0; publish({ status: 'ready', version: info.version, percent: 100 }); });
    au.on('error', (err) => {
      log('updater error: ' + (err && err.message));
      if (state.status !== 'ready') publish({ status: 'error', message: String((err && err.message) || err).slice(0, 200) });
    });
    return au;
  }

  function onFail(err, manual) {
    log('update check failed: ' + (err && err.message));
    if (state.status !== 'ready') publish({ status: 'error', message: String((err && err.message) || err).slice(0, 200) });
    if (!manual && retry < RETRY_MS.length) timers.setTimeout(() => check(false), RETRY_MS[retry++]);
  }

  async function check(manual = false) {
    if (!supported) return state;
    // one update process at a time; never re-download something that is already staged
    if (busy || state.status === 'downloading' || state.status === 'ready') return state;
    busy = true;
    try {
      const u = ensure();
      publish({ status: 'checking', message: '' });
      const res = await u.checkForUpdates();
      if (res && res.downloadPromise) res.downloadPromise.catch((e) => onFail(e, manual));
      if (state.status === 'checking') publish({ status: 'uptodate' }); // no event arrived (e.g. dev mode)
    } catch (e) {
      onFail(e, manual);
    } finally {
      busy = false;
    }
    return state;
  }

  /** Show "DocuView is Updated!" once, only when the installed version is newer than the last one that ran. */
  function announceIfUpdated() {
    if (!announce) return;
    const saved = readJson('state.json', {});
    const cur = app.getVersion();
    const last = saved.lastVersion;
    if (last !== cur) writeJson('state.json', { ...saved, lastVersion: cur });
    if (last && cmpVersion(cur, last) > 0) {
      timers.setTimeout(() => send('update:installed', { version: cur }), NOTICE_DELAY_MS);
    }
  }

  function start() {
    if (started) return;
    started = true;
    ipcMain.handle('update:check', () => check(true));
    ipcMain.handle('update:state', () => state);
    if (!supported) return;
    const first = timers.setTimeout(() => check(false), CHECK_DELAY_MS);
    const every = timers.setInterval(() => check(false), CHECK_EVERY_MS);
    if (first && first.unref) first.unref();
    if (every && every.unref) every.unref();
  }

  return { start, check, announceIfUpdated, getState: () => state };
}

module.exports = { createUpdater, cmpVersion, isUpdateSupported };
