// Android bridge. The Electron app gets `window.api` from its preload script; inside the Android app the same
// `window.api` is built here on top of the native bridge (`window.DocuViewAndroid`, see MainActivity.java).
// On Windows and Linux `window.api` already exists, so this file does nothing there.
(function () {
  'use strict';
  if (window.api || !window.DocuViewAndroid) return;
  var B = window.DocuViewAndroid;
  var UPI_ID = 'subhamkumarprusty582-1@okicici';
  var MAIL_TO = 'aiwebnix@gmail.com';
  var ISSUE_BASE = 'https://github.com/Tombytee/DocuView/issues/new?';
  var GMAIL_BASE = 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(MAIL_TO) + '&';
  function parse(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  var info = parse(B.info()) || {};
  var noop = function () {};
  var MAX_MB = info.lowEnd ? 80 : 200; // a phone cannot hold a 600 MB document in memory

  document.documentElement.classList.add('android');

  // ---- no zoom of any kind: it must feel like a native app, not a web page.
  // (The native side also swallows two-finger gestures; this is the second lock, in case a WebView ignores it.)
  (function lockZoom() {
    var meta = document.querySelector('meta[name="viewport"]');
    if (!meta) { meta = document.createElement('meta'); meta.name = 'viewport'; document.head.appendChild(meta); }
    meta.setAttribute('content', 'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, interactive-widget=resizes-content');
    var stop = function (e) { if (e.touches && e.touches.length > 1 && e.cancelable) e.preventDefault(); };
    document.addEventListener('touchstart', stop, { passive: false });
    document.addEventListener('touchmove', stop, { passive: false });
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); }); });
    document.addEventListener('wheel', function (e) { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
    document.addEventListener('dblclick', function (e) { e.preventDefault(); });
  })();

  // ---- files: the picker and "Open with" hand us content:// URIs; the native side streams them to fetch()
  var files = new Map();
  var pickResolve = null;
  window.__dvPicked = function (s) {
    var r = pickResolve; pickResolve = null;
    var o = parse(s);
    if (o && o.uri) files.set(o.uri, o);
    if (r) r(o && o.uri ? o.uri : null);
  };
  var openCb = null, pendingOpen = [];
  window.__dvOpen = function (s) {
    var o = parse(s); if (!o || !o.uri) return;
    files.set(o.uri, o);
    if (openCb) openCb(o.uri); else pendingOpen.push(o.uri);
  };
  function extOf(name, mime) {
    var e = name && name.indexOf('.') > 0 ? name.split('.').pop().toLowerCase() : '';
    return e && e.length <= 8 ? e : (mime ? String(mime) : '');
  }

  // ---- recent files (kept on the phone, in the app's own storage)
  var RK = 'docuview.recent';
  function loadRecent() { try { var l = JSON.parse(localStorage.getItem(RK) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
  function saveRecent(l) { l = l.slice(0, 30); try { localStorage.setItem(RK, JSON.stringify(l)); } catch (e) { /* storage full or blocked */ } return l; }

  // ---- find in page (documents without their own search)
  var findCb = noop, findActive = 0;
  function countMatches(q) {
    var v = document.getElementById('viewer'); if (!v || !q) return 0;
    var t = (v.innerText || '').toLowerCase(), n = 0, i = 0; q = q.toLowerCase();
    while ((i = t.indexOf(q, i)) !== -1) { n++; i += q.length; }
    return n;
  }

  // ---- updates: the native side looks at the latest GitHub release, downloads the APK with Android's DownloadManager
  // and hands it to the system installer. The page only shows the state.
  var ustate = { status: 'idle' }, ucbs = [], lastCheck = 0, lastTry = 0, silentCheck = false, avail = null;
  function setUpdate(s) { ustate = s; ucbs.slice().forEach(function (cb) { cb(s); }); }
  function newer(a, b) {
    var x = String(a).replace(/^v/, '').split('.').map(Number), y = String(b).replace(/^v/, '').split('.').map(Number);
    for (var i = 0; i < 3; i++) { var d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
    return false;
  }
  window.__dvUpdate = function (s) {
    var r = parse(s), quiet = silentCheck; silentCheck = false;
    if (r && !r.error && r.version) { try { localStorage.setItem('docuview.lastUpdateOk', String(Date.now())); } catch (e) { /* ignore */ } }
    if (!r || r.error) { if (ustate.status === 'checking' || !quiet) setUpdate({ status: quiet ? 'idle' : 'error' }); return; }
    var v = String(r.version).replace(/^v/, '');
    if (!newer(v, info.version)) { setUpdate({ status: 'uptodate' }); return; }
    // a download for this version is already running: keep showing it
    if (ustate.status === 'downloading' && ustate.version === v) return;
    avail = { version: v, url: r.url, size: Number(r.size) || 0, notes: String(r.notes || ''), cached: !!r.cached };
    setUpdate(r.cached ? { status: 'ready', native: true, version: v, size: avail.size, notes: avail.notes }
                       : { status: 'available', native: true, version: v, url: r.url, size: avail.size, notes: avail.notes });
    window.dispatchEvent(new CustomEvent('dv-update-available', { detail: { version: v, notes: avail.notes, size: avail.size, auto: quiet, cached: avail.cached } }));
  };
  window.__dvUpdateProgress = function (s) {
    var r = parse(s); if (!r) return;
    var v = String(r.version || (avail && avail.version) || '');
    var base = avail && avail.version === v ? avail : { version: v, size: 0, notes: '' };
    switch (r.state) {
      case 'downloading': setUpdate({ status: 'downloading', native: true, version: v, percent: r.percent || 0, size: base.size, notes: base.notes }); break;
      case 'done': setUpdate({ status: 'ready', native: true, version: v, size: base.size, notes: base.notes }); break;
      case 'failed': setUpdate({ status: 'available', native: true, version: v, url: base.url, size: base.size, notes: base.notes, failed: r.reason || 'failed' }); break;
      case 'cancelled': setUpdate(base.url ? { status: 'available', native: true, version: v, url: base.url, size: base.size, notes: base.notes } : { status: 'idle' }); break;
      case 'needperm': window.dispatchEvent(new CustomEvent('dv-update-needperm')); break;
      case 'installing': window.dispatchEvent(new CustomEvent('dv-update-installing')); break;
    }
  };
  function checkNow(quiet) {
    if (ustate.status === 'checking' || ustate.status === 'downloading') return;
    lastCheck = Date.now(); silentCheck = !!quiet;
    if (!quiet) setUpdate({ status: 'checking' });
    B.checkUpdate();
  }
  // Automatic checks: shortly after the app opens, every time you come back to it, when the network returns, and every
  // 15 minutes while it is open. A check is skipped when GitHub answered less than 30 minutes ago; after a failed one
  // (no network) the next try may come after one minute. A newer version opens the update dialog by itself.
  var OK_GAP = 30 * 60 * 1000, TRY_GAP = 60 * 1000;
  function autoCheck() {
    if (document.hidden || ustate.status === 'checking' || ustate.status === 'downloading') return;
    var now = Date.now(), ok = 0;
    try { ok = Number(localStorage.getItem('docuview.lastUpdateOk') || 0); } catch (e) { /* ignore */ }
    if (now - ok < OK_GAP || now - lastTry < TRY_GAP) return;
    lastTry = now;
    checkNow(true);
  }
  setTimeout(autoCheck, 2500);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(autoCheck, 800); });
  window.addEventListener('online', function () { setTimeout(autoCheck, 1500); });
  setInterval(autoCheck, 15 * 60 * 1000);

  // Android asks for memory back (or the page process was rebuilt): viewers free what is not on screen.
  window.__dvTrim = function (level) { try { window.dispatchEvent(new CustomEvent('dv-trim', { detail: { level: Number(level) || 0 } })); } catch (e) { /* ignore */ } };

  // ---- hardware back button / back gesture: the app decides what "back" means
  window.__dvBack = function () { return !!(window.__dvHandleBack && window.__dvHandleBack()); };

  var fsCb = noop;
  function safeUrl(u) {
    try {
      var p = new URL(u);
      if (p.protocol === 'https:' || p.protocol === 'http:' || p.protocol === 'mailto:') return p.toString();
      if (p.protocol === 'upi:' && p.searchParams.get('pa') === UPI_ID) return p.toString();
    } catch (e) { /* invalid */ }
    return '';
  }

  window.api = {
    platform: 'android',
    lowEnd: !!info.lowEnd,
    recovered: !!info.recovered,
    appVersion: info.version || '',
    maxMb: MAX_MB,
    update: {
      // resolves with the result of the check (up to date, available, error ...)
      check: function () {
        if (ustate.status === 'downloading') return Promise.resolve(ustate);
        return new Promise(function (resolve) {
          var done = false, cb = function (s) {
            if (done || s.status === 'checking') return;
            done = true; ucbs.splice(ucbs.indexOf(cb), 1); clearTimeout(t); resolve(s);
          };
          var t = setTimeout(function () { if (!done) { cb(ustate.status === 'checking' ? { status: 'error' } : ustate); if (ustate.status === 'checking') setUpdate({ status: 'error' }); } }, 15000);
          ucbs.push(cb);
          checkNow(false);
        });
      },
      state: async function () { return ustate; },
      download: async function () {
        if (ustate.status !== 'available' || !ustate.url) return false;
        var v = ustate.version, u = ustate.url;
        setUpdate(Object.assign({}, ustate, { status: 'downloading', percent: 0, failed: '' }));
        var ok = !!B.downloadUpdate(u, v);
        if (!ok) setUpdate(Object.assign({}, ustate, { status: 'available', failed: 'start' }));
        return ok;
      },
      cancel: async function () { B.cancelUpdate(); return true; },
      install: async function () {
        if (ustate.status !== 'ready') return false;
        return !!B.installUpdate(ustate.version);
      },
      onStatus: function (cb) { ucbs.push(cb); },
      onInstalled: noop,
    },
    openDialog: function () {
      return new Promise(function (resolve) { pickResolve = resolve; B.pick(); });
    },
    // opts.full = read the whole file now. Big PDFs are NOT read into memory: pdf.js streams them piece by piece from
    // the native side (HTTP Range), which opens them faster and keeps memory low. If that ever fails the page asks again with full.
    readFile: async function (uri, opts) {
      var m = files.get(uri);
      if (!m) { m = parse(B.meta(uri)); if (!m) throw new Error('NOT_FOUND'); files.set(uri, m); }
      var name = m.name || 'document';
      var ext = extOf(name, m.ext);
      var url = '/__file/?u=' + encodeURIComponent(uri);
      var streamable = ext === 'pdf' && m.size > 6 * 1048576 && !(opts && opts.full);
      if (streamable) {
        if (m.size > (info.lowEnd ? 300 : 600) * 1048576) throw new Error('TOO_LARGE');
        return { path: uri, name: name, ext: ext, size: m.size, data: new Uint8Array(0), url: url };
      }
      if (m.size > MAX_MB * 1048576) throw new Error('TOO_LARGE');
      var res;
      try { res = await fetch(url, { cache: 'no-store' }); } catch (e) { throw new Error('NOT_FOUND'); }
      if (!res.ok) throw new Error('NOT_FOUND');
      var data = new Uint8Array(await res.arrayBuffer());
      return { path: uri, name: name, ext: extOf(name, m.ext), size: data.length, data: data };
    },
    readDocText: function () { return Promise.reject(new Error('DOC_NOT_ON_ANDROID')); },
    getInitialFile: async function () {
      var o = parse(B.initial());
      B.ready();
      if (o && o.uri) { files.set(o.uri, o); return o.uri; }
      return null;
    },
    pathForFile: function () { return ''; },
    recent: {
      get: async function () { return loadRecent(); },
      add: async function (e) { var l = loadRecent().filter(function (r) { return r.path !== e.path; }); l.unshift({ path: e.path, name: e.name, ext: e.ext, size: e.size, openedAt: Date.now() }); return saveRecent(l); },
      remove: async function (p) { return saveRecent(loadRecent().filter(function (r) { return r.path !== p; })); },
      clear: async function () { return saveRecent([]); },
    },
    setDocOpen: noop,
    onMenuCommand: noop,
    setFullscreen: function (on) { B.fullscreen(!!on); fsCb(!!on); },
    setTheme: function (mode) { B.theme(mode === 'dark' ? 'dark' : 'light'); },
    find: function (text, o) {
      o = o || {};
      var back = o.forward === false;
      var ok = window.find(text, false, back, true, false, false, false);
      var total = ok ? countMatches(text) : 0;
      if (!o.findNext) findActive = 1; else findActive = back ? (findActive > 1 ? findActive - 1 : total) : (findActive < total ? findActive + 1 : 1);
      findCb({ active: total ? Math.min(findActive, total) : 0, total: total });
    },
    stopFind: function () { try { var s = window.getSelection(); if (s) s.removeAllRanges(); } catch (e) { /* ignore */ } },
    feedback: {
      diag: async function () {
        var m = /Chrome\/(\d+)/.exec(navigator.userAgent);
        return { version: info.version || '', install: 'Android app', arch: info.abi || '', os: info.os || 'Android', electron: '', chrome: m ? m[1] : '', language: navigator.language || '', lowEnd: !!info.lowEnd };
      },
      open: async function (url) { return typeof url === 'string' && url.length <= 8000 && url.indexOf(ISSUE_BASE) === 0 && !!B.openExternal(url); },
      mail: async function (url) {
        return typeof url === 'string' && url.length <= 6200 && (url.indexOf('mailto:' + MAIL_TO + '?') === 0 || url.indexOf(GMAIL_BASE) === 0) && !!B.openExternal(url);
      },
      copy: async function (text) { return typeof text === 'string' && text.length <= 30000 && !!B.copy(text); },
    },
    // a short vibration, only for the three known kinds; anything else is ignored
    haptic: function (kind) { if (kind === 'tick' || kind === 'limit' || kind === 'confirm') { try { B.haptic(kind); } catch (e) { /* older native shell */ } } },
    openExternal: function (url) { var u = safeUrl(url); if (u) B.openExternal(u); },
    copyText: async function (t) { return String(t) === UPI_ID && !!B.copy(UPI_ID); },
    onOpenPath: function (cb) { openCb = cb; pendingOpen.splice(0).forEach(cb); },
    onFullscreen: function (cb) { fsCb = cb; },
    onFindResult: function (cb) { findCb = cb; },
  };
})();
