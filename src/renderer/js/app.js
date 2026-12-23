import { UserError, esc, el } from './util.js';
import { initFeedback } from './feedback-ui.js';

const api = window.api;
const $ = (s) => document.querySelector(s);

// ---------------------------------------------------------------- format tables
const LOADERS = {
  pdf: () => import('./viewers/pdf.js'),
  docx: () => import('./viewers/docx.js'),
  doc: () => import('./viewers/doc.js'),
  sheet: () => import('./viewers/sheet.js'),
  pptx: () => import('./viewers/pptx.js'),
  text: () => import('./viewers/text.js'),
  markdown: () => import('./viewers/markdown.js'),
  html: () => import('./viewers/html.js'),
  rtf: () => import('./viewers/rtf.js'),
  odt: () => import('./viewers/odt.js'),
  epub: () => import('./viewers/epub.js'),
  image: () => import('./viewers/image.js'),
};
const EXT_KIND = {
  pdf: 'pdf', docx: 'docx', doc: 'doc', rtf: 'rtf', odt: 'odt',
  xlsx: 'sheet', xls: 'sheet', ods: 'sheet', csv: 'sheet', tsv: 'sheet',
  pptx: 'pptx', odp: 'pptx',
  txt: 'text', log: 'text', ini: 'text', json: 'text', yml: 'text', yaml: 'text', xml: 'text',
  md: 'markdown', markdown: 'markdown', html: 'html', htm: 'html', epub: 'epub',
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', bmp: 'image', svg: 'image',
  // Office / OpenDocument variants: same file structure, same viewers
  docm: 'docx', dotx: 'docx', xlsm: 'sheet', xltx: 'sheet', pptm: 'pptx', ppsx: 'pptx', potx: 'pptx',
  ott: 'odt', ots: 'sheet', otp: 'pptx',
  // more image types the built-in engine decodes
  avif: 'image', ico: 'image', jfif: 'image',
  // source code and config files (colour-coded, never executed)
  js: 'text', ts: 'text', css: 'text', py: 'text', c: 'text', cpp: 'text', sql: 'text', sh: 'text', toml: 'text', srt: 'text',
};
const BADGE = {
  pdf: 'pdf', doc: 'word', docx: 'word', rtf: 'word', odt: 'word', docm: 'word', dotx: 'word', ott: 'word',
  xls: 'excel', xlsx: 'excel', ods: 'excel', csv: 'excel', tsv: 'excel', xlsm: 'excel', xltx: 'excel', ots: 'excel',
  ppt: 'ppt', pptx: 'ppt', odp: 'ppt', pptm: 'ppt', ppsx: 'ppt', potx: 'ppt', otp: 'ppt',
  html: 'web', htm: 'web', xml: 'web', md: 'web', epub: 'book',
};
const CHIPS = ['PDF', 'DOCX', 'DOC', 'XLSX', 'XLS', 'PPTX', 'PPSX', 'TXT', 'RTF', 'ODT', 'ODS', 'ODP', 'CSV', 'MD', 'HTML', 'XML', 'EPUB', 'JSON', 'Code', 'Images'];
const SHORTCUTS = [
  ['Open file', 'Ctrl+O'], ['Find', 'Ctrl+F'], ['Next / previous match', 'F3 / Shift+F3'],
  ['Zoom in / out', 'Ctrl++ / Ctrl+-'], ['Fit width', 'Ctrl+0'], ['Fit page', 'Ctrl+9'], ['Actual size', 'Ctrl+1'],
  ['Next / previous page', 'Ctrl+↓ / Ctrl+↑'], ['First / last page', 'Ctrl+Home / Ctrl+End'], ['Go to page', 'Ctrl+G'],
  ['Rotate right / left', 'Ctrl+R / Ctrl+Shift+R'], ['Full screen', 'F11'], ['Toggle dark theme', 'Ctrl+Shift+D'],
  ['Close document', 'Ctrl+W'], ['Settings', 'Ctrl+,'], ['Send feedback', 'F1'], ['Back / close find', 'Esc'],
];
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

// ---------------------------------------------------------------- settings & theme
const defaults = { theme: 'system', zoom: 'fit', invert: false, motion: !!api.lowEnd, opens: 0, asked: 0 }; // low-end PCs start with reduced motion
let settings = { ...defaults };
try { Object.assign(settings, JSON.parse(localStorage.getItem('docuview.settings') || '{}')); } catch { /* ignore */ }
const saveSettings = () => { try { localStorage.setItem('docuview.settings', JSON.stringify(settings)); } catch { /* ignore */ } };
const mq = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const dark = settings.theme === 'system' ? mq.matches : settings.theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.classList.toggle('invert-docs', !!settings.invert);
  document.body.classList.toggle('reduce-motion', !!settings.motion);
  api.setTheme(dark ? 'dark' : 'light');
}
mq.addEventListener('change', applyTheme);

// ---------------------------------------------------------------- state
document.documentElement.dataset.platform = api.platform || 'win32'; // CSS adapts the window chrome per OS
const state = { view: 'home', file: null, ctrl: null, zoom: 1, mode: 'fixed', pages: 1, page: 1, fs: false };
const viewer = $('#viewer');
let opening = false;
let queued = null;
let lastFindQ = '';

function toast(msg, ms = 3200) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), ms);
}
const progress = (on) => $('#progress').classList.toggle('on', on);
const kindBadge = (ext) => BADGE[ext] || '';
const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const dirOf = (p) => p.slice(0, Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')));
function ago(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  if (s < 172800) return 'Yesterday';
  return new Date(t).toLocaleDateString();
}

// ---------------------------------------------------------------- views
function showView(name) {
  state.view = name;
  document.documentElement.dataset.view = name; window.dispatchEvent(new CustomEvent('dv-view-change')); // lets CSS (mobile layout) react to the current screen
  for (const v of ['home', 'recent', 'settings', 'doc']) $('#view-' + v).hidden = v !== name;
  document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  if (name !== 'home') $('#donate-prompt').hidden = true;
  else setTimeout(maybeAskSupport, 1800);
  $('#toolbar').hidden = name !== 'doc';
  $('#doc-title').textContent = name === 'doc' && state.file ? state.file.name : 'DocuView';
  if (name === 'home' || name === 'recent') renderRecent();
  if (name === 'doc') viewer.focus({ preventScroll: true });
  api.setDocOpen(name === 'doc' && !!state.ctrl);
}

function recentRow(r, card) {
  const n = el('div', 'row');
  n.tabIndex = 0;
  n.innerHTML = `<div class="badge ${kindBadge(r.ext)}">${esc(r.ext.slice(0, 4))}</div>
    <div class="meta"><b>${esc(r.name)}</b><small>${esc(dirOf(r.path))}</small><small>${ago(r.openedAt)} · ${fmtSize(r.size)}</small></div>`;
  const go = () => openPath(r.path);
  n.addEventListener('click', go);
  n.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  return n;
}

async function renderRecent() {
  const list = await api.recent.get();
  const home = $('#home-recent');
  home.replaceChildren();
  if (state.file) {
    const c = el('div', 'row current');
    c.tabIndex = 0;
    c.innerHTML = `<div class="badge ${kindBadge(state.file.ext)}">${esc(state.file.ext.slice(0, 4))}</div><div class="meta"><b>${esc(state.file.name)}</b><small>Continue reading</small></div>`;
    c.addEventListener('click', () => showView('doc'));
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter') showView('doc'); });
    home.append(c);
  }
  list.filter((r) => !state.file || r.path !== state.file.path).slice(0, 8).forEach((r) => home.append(recentRow(r, true)));
  if (!home.children.length) home.append(el('div', 'empty-msg', 'Documents you open will show up here.'));
  const full = $('#recent-list');
  full.replaceChildren();
  list.forEach((r) => {
    const row = recentRow(r, false);
    const x = el('button', 'ghost', '<svg class="i"><use href="#i-x"/></svg>');
    x.title = 'Remove from list';
    x.addEventListener('click', async (e) => { e.stopPropagation(); await api.recent.remove(r.path); renderRecent(); });
    row.append(x);
    full.append(row);
  });
  if (!list.length) full.append(el('div', 'empty-msg', 'No recent files yet.'));
}

// ---------------------------------------------------------------- opening documents
function sniffKind(file) {
  const d = file.data;
  const ext = file.ext;
  const isZip = d[0] === 0x50 && d[1] === 0x4b;
  const isOle = d[0] === 0xd0 && d[1] === 0xcf && d[2] === 0x11 && d[3] === 0xe0;
  const head = String.fromCharCode(...d.subarray(0, 6));
  if (ext === 'pdf') return 'pdf';
  if (head.startsWith('{\\rtf') && ['doc', 'docx', 'rtf', 'txt'].includes(ext)) return 'rtf';
  if (ext === 'doc') return isZip ? 'docx' : 'doc';
  if (['docx', 'docm', 'dotx', 'pptx', 'pptm', 'ppsx', 'potx'].includes(ext) && isOle) {
    throw new UserError('This file is encrypted (password-protected) or is an older binary file with the wrong extension. Remove the password in Office, or save it as a new .' + ext + ', then open it again.', 'Protected document');
  }
  if (ext === 'ppt') {
    if (isZip) return 'pptx';
    throw new UserError('Legacy PowerPoint (.ppt) files cannot be rendered. Open the file in PowerPoint, choose Save As → .pptx, then open the .pptx here.', 'Format not supported');
  }
  if (EXT_KIND[ext]) return EXT_KIND[ext];
  // unknown extension: open as text if it looks like text
  const probe = d.subarray(0, 8192);
  if (!probe.includes(0)) return 'text';
  throw new UserError(`The “.${ext || 'unknown'}” format is not supported. Supported formats: PDF, Word (.docx, .docm, .dotx, .doc), Excel (.xlsx, .xlsm, .xltx, .xls), PowerPoint (.pptx, .ppsx, .pptm, .potx), OpenDocument (.odt, .ods, .odp and templates), RTF, TXT, CSV, Markdown, HTML, XML, EPUB, source code and common image types.`, 'Format not supported');
}

function destroyCurrent() {
  if (state.ctrl) { try { state.ctrl.destroy(); } catch { /* ignore */ } }
  state.ctrl = null;
  viewer.replaceChildren();
  viewer.className = '';
  viewer.removeAttribute('style');
  closeFind();
  $('#notice').hidden = true;
}

function showError(err, file) {
  viewer.replaceChildren();
  const c = el('div', 'error-card');
  const msg = err && err.userFacing ? err.message : 'This file may be damaged, or it uses features that DocuView cannot display.';
  const title = err && err.title ? err.title : 'Something went wrong';
  c.innerHTML = `<svg class="i"><use href="#i-warn"/></svg><h3>${esc(title)}</h3><p>${esc(msg)}</p>
    ${file ? `<p><small>${esc(file.name)}</small></p>` : ''}
    ${err && !err.userFacing ? `<details><summary>Technical details</summary>${esc(String(err.message || err))}</details>` : ''}
    <div class="err-actions"><button class="primary" id="err-open"><svg class="i"><use href="#i-open"/></svg><span>Open another file</span></button>
    <button class="tonal" id="err-report"><svg class="i"><use href="#i-bug"/></svg><span>Report this problem</span></button></div>`;
  viewer.append(c);
  c.querySelector('#err-open').addEventListener('click', chooseFile);
  c.querySelector('#err-report').addEventListener('click', () => {
    const ext = file && file.ext ? '.' + file.ext : 'a file';
    feedback.open({ type: 'bug', title: `Cannot open ${ext} file`, message: `I tried to open ${ext === 'a file' ? 'a file' : 'a ' + ext + ' file'} and got this message: "${msg}"\n\nWhat I was doing:\n`, error: err && err.message ? String(err.message) : '', file: file ? { ext: file.ext, size: file.size } : null });
  });
}

async function openPath(p) {
  if (opening) { queued = p; return; }
  opening = true;
  progress(true);
  try {
    let file;
    try {
      file = await api.readFile(p);
    } catch (e) {
      const m = String(e && e.message);
      if (m.includes('NOT_FOUND')) { toast('That file no longer exists.'); await api.recent.remove(p); renderRecent(); return; }
      if (m.includes('TOO_LARGE')) { toast(`That file is larger than ${api.maxMb || 600} MB and cannot be opened.`); return; }
      toast('Could not read that file. It may be locked by another program.');
      return;
    }
    await openFile(file);
  } finally {
    opening = false;
    progress(false);
    if (queued) { const q = queued; queued = null; openPath(q); }
  }
}

// Only one document is opened at a time, and only the newest request counts. Before this, tapping a second file (or
// pressing Back) while the first was still loading let both write into the same screen, which showed broken pages.
let openSeq = 0;
let openChain = Promise.resolve();
function openFile(file) {
  const token = ++openSeq;
  openChain = openChain.then(() => openFileNow(file, token)).catch((e) => console.error(e));
  return openChain;
}

async function openFileNow(file, token) {
  if (token !== openSeq) return;           // a newer request replaced this one before it started
  destroyCurrent();
  state.file = file;
  $('#loader').hidden = false;
  state.pages = 1; state.page = 1;
  updatePageUI();
  showView('doc');
  const ctx = {
    setPages(n) { state.pages = n; updatePageUI(); },
    setPage(n) { state.page = n; updatePageUI(); },
    notice(msg) { $('#notice span').textContent = msg; $('#notice').hidden = false; },
    askPassword(reason) {
      return new Promise((resolve) => {
        const dlg = $('#pwd-dialog');
        $('#pwd-msg').textContent = reason || 'This document is protected. Enter the password to open it.';
        const input = $('#pwd-input');
        input.value = '';
        dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok' ? input.value : null), { once: true });
        dlg.returnValue = 'cancel';
        dlg.showModal();
        input.focus();
      });
    },
  };
  try {
    const kind = sniffKind(file);
    const mod = await LOADERS[kind]();
    if (['docm', 'xlsm', 'pptm'].includes(file.ext)) ctx.notice('This file can contain macros. DocuView only displays it and never runs them.');
    if (kind === 'text' && !EXT_KIND[file.ext]) ctx.notice(`Unknown file type “.${file.ext}” — shown as plain text.`);
    const ctrl = await mod.render(file, viewer, ctx);
    if (token !== openSeq) {                // replaced or closed while it was loading: throw the result away
      try { ctrl.destroy(); } catch { /* ignore */ }
      viewer.replaceChildren();
      return;
    }
    state.ctrl = ctrl;
    api.setDocOpen(true);
    configureToolbar();
    if (ctrl.zoomable) {
      if (api.platform === 'android' && ctrl.reflow) setZoom(1, 'fixed'); // text reflows to the screen, no shrinking
      else if (settings.zoom === 'fit') setZoom(Math.min(ctrl.fit('width'), ctrl.maxAutoZoom || 1.25), 'width'); else setZoom(1, 'fixed');
    }
    await api.recent.add({ path: file.path, name: file.name, ext: file.ext, size: file.size });
    settings.opens = (settings.opens || 0) + 1; saveSettings();
    viewer.focus({ preventScroll: true });
    if (api.platform === 'android') file.data = null;   // everything it needed is parsed; do not keep a second copy of a big file
  } catch (err) {
    if (token !== openSeq) { viewer.replaceChildren(); return; }
    if (err && err.userFacing) console.info(err.message); else console.error(err);
    state.ctrl = null;
    api.setDocOpen(false);
    configureToolbar();
    showError(err, file);
  }
  $('#loader').hidden = true;
  $('#doc-title').textContent = file.name;
  document.title = file.name + ' — DocuView';
}

async function chooseFile() {
  const p = await api.openDialog();
  if (p) openPath(p);
}

function closeDoc() {
  openSeq++;                      // a document that is still loading must not appear after this
  $('#loader').hidden = true;
  destroyCurrent();
  state.file = null;
  document.title = 'DocuView';
  showView('home');
}

// ---------------------------------------------------------------- toolbar
function configureToolbar() {
  const c = state.ctrl;
  $('#g-zoom').hidden = !(c && c.zoomable);
  $('#b-rot').hidden = !(c && c.rotate);
  $('#g-pages').hidden = !(c && c.goto);
  $('#g-tools').hidden = !c;
}
function updatePageUI() {
  $('#page-total').textContent = '/ ' + state.pages;
  const inp = $('#page-input');
  if (document.activeElement !== inp) inp.value = state.page;
  $('#g-pages').hidden = !(state.ctrl && state.ctrl.goto) || state.pages < 2;
}

function setZoom(z, mode = 'fixed') {
  const c = state.ctrl;
  if (!c || !c.zoomable) return;
  z = Math.min(c.maxZoom || 5, Math.max(c.minZoom || 0.25, z));
  // Remember which part of the document is in the middle of the window, so zooming keeps looking at the same spot
  // (both directions; previously only the vertical position was restored and the view drifted to the left edge).
  const ratio = viewer.scrollHeight ? viewer.scrollTop / viewer.scrollHeight : 0;
  const cx = viewer.scrollWidth ? (viewer.scrollLeft + viewer.clientWidth / 2) / viewer.scrollWidth : 0.5;
  state.zoom = z;
  state.mode = mode;
  c.applyZoom(z);
  if (!c.keepsScroll) viewer.scrollTop = ratio * viewer.scrollHeight;
  viewer.scrollLeft = Math.max(0, cx * viewer.scrollWidth - viewer.clientWidth / 2);
  $('#zoom-label').textContent = Math.round(z * 100) + '%';
}
function zoomStep(dir) {
  const z = state.zoom;
  const next = dir > 0 ? ZOOMS.find((v) => v > z + 0.001) || ZOOMS[ZOOMS.length - 1] : [...ZOOMS].reverse().find((v) => v < z - 0.001) || ZOOMS[0];
  setZoom(next);
}
function fit(mode) { if (state.ctrl && state.ctrl.zoomable) setZoom(state.ctrl.fit(mode), mode); }
function gotoPage(n) {
  const c = state.ctrl;
  if (!c || !c.goto) return;
  n = Math.min(state.pages, Math.max(1, n | 0));
  c.goto(n);
  state.page = n;
  updatePageUI();
}
function rotate(d) { if (state.ctrl && state.ctrl.rotate) state.ctrl.rotate(d); }

// ---------------------------------------------------------------- find
function openFind() {
  if (state.view !== 'doc' || !state.ctrl) return;
  $('#findbar').hidden = false;
  const i = $('#find-input');
  i.focus();
  i.select();
}
function closeFind() {
  if ($('#findbar').hidden) return;
  $('#findbar').hidden = true;
  $('#find-count').textContent = '';
  lastFindQ = '';
  api.stopFind();
  if (state.ctrl && state.ctrl.clearSearch) state.ctrl.clearSearch();
  viewer.focus({ preventScroll: true });
}
async function doFind(dir = 1, fresh = false) {
  const q = $('#find-input').value;
  const c = state.ctrl;
  if (!c) return;
  if (!q) { $('#find-count').textContent = ''; api.stopFind(); if (c.clearSearch) c.clearSearch(); lastFindQ = ''; return; }
  if (c.search) {
    $('#find-count').textContent = 'Searching…';
    const r = await c.search(q, dir);
    if (r) $('#find-count').textContent = r.total ? `${r.index} / ${r.total}` : 'No results';
  } else {
    api.find(q, { forward: dir > 0, findNext: !fresh && lastFindQ === q });
    lastFindQ = q;
    setTimeout(() => $('#find-input').focus(), 0);
  }
}
api.onFindResult((r) => {
  if (state.ctrl && !state.ctrl.search) $('#find-count').textContent = r.total ? `${r.active} / ${r.total}` : 'No results';
});

// ---------------------------------------------------------------- fullscreen
function toggleFullscreen() { api.setFullscreen(!state.fs); }
api.onFullscreen((on) => {
  state.fs = on;
  document.body.classList.toggle('fs', on);
  document.body.classList.remove('show-bar');
  if (state.mode !== 'fixed') setTimeout(() => fit(state.mode), 80);
});
window.addEventListener('mousemove', (e) => {
  if (!state.fs) return;
  if (e.clientY < 10) document.body.classList.add('show-bar');
  else if (e.clientY > 70) document.body.classList.remove('show-bar');
});

// ---------------------------------------------------------------- wiring
document.querySelectorAll('.nav').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
$('#b-open').addEventListener('click', chooseFile);
$('#b-open-big').addEventListener('click', chooseFile);
$('#b-prev').addEventListener('click', () => gotoPage(state.page - 1));
$('#b-next').addEventListener('click', () => gotoPage(state.page + 1));
$('#page-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { gotoPage(parseInt(e.target.value, 10) || 1); viewer.focus(); }
  e.stopPropagation();
});
$('#page-input').addEventListener('blur', updatePageUI);
$('#b-zin').addEventListener('click', () => zoomStep(1));
$('#b-zout').addEventListener('click', () => zoomStep(-1));
$('#b-fitw').addEventListener('click', () => fit('width'));
$('#b-fitp').addEventListener('click', () => fit('page'));
$('#b-rot').addEventListener('click', () => rotate(90));
$('#b-search').addEventListener('click', openFind);
$('#b-full').addEventListener('click', toggleFullscreen);
$('#b-clear-recent').addEventListener('click', async () => { await api.recent.clear(); renderRecent(); });
$('#b-notice-x').addEventListener('click', () => ($('#notice').hidden = true));
$('#b-find-x').addEventListener('click', closeFind);
$('#b-find-next').addEventListener('click', () => doFind(1));
$('#b-find-prev').addEventListener('click', () => doFind(-1));
let findTimer = 0;
$('#find-input').addEventListener('input', () => { clearTimeout(findTimer); findTimer = setTimeout(() => doFind(1, true), 250); });
$('#find-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); clearTimeout(findTimer); doFind(e.shiftKey ? -1 : 1); }
  else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
});

// settings UI
$('#s-theme').value = settings.theme;
$('#s-zoom').value = settings.zoom;
$('#s-invert').checked = settings.invert;
$('#s-motion').checked = settings.motion;
$('#s-theme').addEventListener('change', (e) => { settings.theme = e.target.value; saveSettings(); applyTheme(); });
$('#s-zoom').addEventListener('change', (e) => { settings.zoom = e.target.value; saveSettings(); });
$('#s-invert').addEventListener('change', (e) => { settings.invert = e.target.checked; saveSettings(); applyTheme(); });
$('#s-motion').addEventListener('change', (e) => { settings.motion = e.target.checked; saveSettings(); applyTheme(); });
$('#shortcut-list').innerHTML = SHORTCUTS.map(([a, k]) => `<div><span>${esc(a)}</span><kbd>${esc(k)}</kbd></div>`).join('');
$('#format-chips').textContent = 'Supported: ' + CHIPS.join(' · ');

// right-click menu commands (the menu itself is native, built in the main process)
function selectAllInViewer() {
  const f = viewer.querySelector('iframe.html-frame');
  if (f && f.contentDocument && f.contentDocument.body) { f.contentDocument.getSelection().selectAllChildren(f.contentDocument.body); return; }
  const s = window.getSelection(); s.removeAllRanges();
  const r = document.createRange(); r.selectNodeContents(viewer); s.addRange(r);
}
api.onMenuCommand((cmd) => {
  if (state.view !== 'doc' || !state.ctrl) return;
  if (cmd === 'selectAll') selectAllInViewer();
  else if (cmd === 'find') openFind();
  else if (state.ctrl.zoomable && cmd === 'zoomIn') zoomStep(1);
  else if (state.ctrl.zoomable && cmd === 'zoomOut') zoomStep(-1);
  else if (state.ctrl.zoomable && cmd === 'fitWidth') fit('width');
});

// Ctrl+wheel zoom
let wheelAcc = 0, wheelRaf = 0;
viewer.addEventListener('wheel', (e) => {
  if (!e.ctrlKey || !state.ctrl || !state.ctrl.zoomable) return;
  e.preventDefault();
  wheelAcc += e.deltaY;
  if (wheelRaf) return;
  wheelRaf = requestAnimationFrame(() => {
    if (Math.abs(wheelAcc) > 4) zoomStep(wheelAcc < 0 ? 1 : -1);
    wheelAcc = 0; wheelRaf = 0;
  });
}, { passive: false });

// refit on resize
// (opening the on-screen keyboard only changes the height: that must not re-render the whole document)
let rz = 0, lastW = window.innerWidth, lastH = window.innerHeight;
window.addEventListener('resize', () => {
  clearTimeout(rz);
  rz = setTimeout(() => {
    const w = window.innerWidth, h = window.innerHeight;
    const changed = w !== lastW || (state.mode === 'page' && h !== lastH && !document.activeElement?.closest?.('#findbar'));
    lastW = w; lastH = h;
    if (changed && state.view === 'doc' && state.mode !== 'fixed') fit(state.mode);
  }, 150);
});

// keyboard
window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return; // dialogs handle their own keys (Esc closes them)
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key;
  const inDoc = state.view === 'doc' && state.ctrl;
  const handled = () => { e.preventDefault(); e.stopPropagation(); };
  if (ctrl && k.toLowerCase() === 'o') return handled(), chooseFile();
  if (ctrl && k === ',') return handled(), showView('settings');
  if (k === 'F1') return handled(), feedback.open({});
  if (ctrl && e.shiftKey && k.toLowerCase() === 'd') {
    handled();
    settings.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    $('#s-theme').value = settings.theme; saveSettings(); applyTheme(); return;
  }
  if (ctrl && k.toLowerCase() === 'w' && state.file) return handled(), closeDoc();
  if (k === 'F11') return handled(), toggleFullscreen();
  if (k === 'Escape') {
    if (!$('#findbar').hidden) return handled(), closeFind();
    if (state.fs) return handled(), api.setFullscreen(false);
    if (state.view !== 'doc') return handled(), showView(state.file ? 'doc' : 'home');
    return;
  }
  if (!inDoc) return;
  if (ctrl && k.toLowerCase() === 'a' && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return handled(), selectAllInViewer();
  if (ctrl && k.toLowerCase() === 'f') return handled(), openFind();
  if (k === 'F3') return handled(), (openFind(), doFind(e.shiftKey ? -1 : 1));
  if (ctrl && (k === '=' || k === '+')) return handled(), zoomStep(1);
  if (ctrl && (k === '-' || k === '_')) return handled(), zoomStep(-1);
  if (ctrl && k === '0') return handled(), fit('width');
  if (ctrl && k === '9') return handled(), fit('page');
  if (ctrl && k === '1') return handled(), setZoom(1);
  if (ctrl && k.toLowerCase() === 'r') return handled(), rotate(e.shiftKey ? -90 : 90);
  if (ctrl && k.toLowerCase() === 'g') return handled(), $('#page-input').focus(), $('#page-input').select();
  if (ctrl && k === 'ArrowDown') return handled(), gotoPage(state.page + 1);
  if (ctrl && k === 'ArrowUp') return handled(), gotoPage(state.page - 1);
  if (ctrl && k === 'Home') return handled(), gotoPage(1);
  if (ctrl && k === 'End') return handled(), gotoPage(state.pages);
}, true);

// drag & drop
let dragDepth = 0;
const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; $('#drop-overlay').hidden = false; });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop-overlay').hidden = true; } });
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $('#drop-overlay').hidden = true;
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (!f) return;
  const p = api.pathForFile(f);
  if (p) openPath(p); else toast('Could not read the dropped item. Drop a file from a folder.');
});

api.onOpenPath((p) => openPath(p));

// ---------------------------------------------------------------- developer links (opened by the main process; https only)
document.querySelectorAll('.chip[data-url]').forEach((b) => b.addEventListener('click', () => api.openExternal(b.dataset.url)));

// ---------------------------------------------------------------- automatic updates (UI only; the work happens in the main process)
$('#app-version').textContent = api.appVersion ? 'v' + api.appVersion : '';
let openUpdateDialog = null;   // set on Android (the update dialog)
let lastUpdate = null;
const mb = (n) => (n ? `${(n / 1048576).toFixed(1)} MB` : '');
function updateText(s) {
  if (s.native) {
    switch (s.status) {
      case 'available': return `Version ${s.version} is available${s.size ? ` (${mb(s.size)})` : ''}. ${s.failed ? 'The last download did not finish. Tap to try again.' : 'Tap Update to see what is new and download it.'}`;
      case 'downloading': return `Downloading version ${s.version}… ${s.percent || 0}%`;
      case 'ready': return `Version ${s.version} is downloaded. Tap Install update to finish.`;
    }
  }
  switch (s.status) {
    case 'checking': return 'Checking for updates…';
    case 'uptodate': return 'DocuView is up to date.';
    case 'downloading': return `Downloading version ${s.version || ''} in the background… ${s.percent || 0}%`;
    case 'ready': return s.manual ? `Version ${s.version} is available. Press Download update to get the new APK, then open it to install.` : `Version ${s.version} is ready. Press Install update, or it installs automatically when you close DocuView.`;
    case 'installing': return 'Installing the update. DocuView will restart in a moment…';
    case 'error': return "Couldn't check for updates. Please check your internet connection.";
    case 'unsupported': return api.platform === 'linux'
      ? 'Automatic updates work in the AppImage version. For the .deb package, download the new version from the website.'
      : 'Automatic updates work in the installed version of DocuView.';
    default: return api.platform === 'android' ? 'DocuView looks for a new version every time it opens. You can also check by hand.' : 'Updates download automatically and install when you close DocuView.';
  }
}
function renderUpdate(s) {
  if (!s) return;
  lastUpdate = s;
  const btn = $('#b-check-update'), ready = s.status === 'ready', busy = s.status === 'installing';
  const open = !!s.native && (s.status === 'available' || s.status === 'downloading');   // Android: opens the update dialog
  $('#update-status').textContent = updateText(s);
  btn.dataset.mode = open ? 'open' : ready || busy ? 'install' : 'check';
  btn.disabled = s.status === 'checking' || (s.status === 'downloading' && !s.native) || busy;
  const hot = ready || busy || open;
  btn.classList.toggle('primary', hot); btn.classList.toggle('tonal', !hot);
  btn.querySelector('span').textContent = busy ? 'Installing…' : open ? (s.status === 'downloading' ? `Downloading… ${s.percent || 0}%` : `Update to ${s.version}`) : ready ? (s.manual ? 'Download update' : 'Install update') : 'Check for updates';
  btn.querySelector('use').setAttribute('href', hot ? '#i-download' : '#i-sync');
}
api.update.onStatus(renderUpdate);
api.update.state().then(renderUpdate);
$('#b-check-update').addEventListener('click', async () => {
  if ($('#b-check-update').dataset.mode === 'open') { if (openUpdateDialog && lastUpdate) openUpdateDialog(lastUpdate); return; }
  if ($('#b-check-update').dataset.mode === 'install') {
    // The user asked for it: close DocuView, install, and start the new version.
    const ok = await api.update.install();
    if (!ok) toast(api.platform === 'android' ? "Couldn't open the installer. Please try again." : "Couldn't start the installation. It will install when you close DocuView.");
    return;
  }
  const s = await api.update.check();
  renderUpdate(s);
  if (s.status === 'uptodate') toast('DocuView is up to date.');
  else if (s.status === 'downloading') toast('Update found. Downloading in the background.');
  else if (s.status === 'ready' || s.status === 'available') {
    if (s.native && openUpdateDialog) openUpdateDialog(s);
    else toast(s.manual ? 'A new version is available.' : 'Update is ready. It installs when you close DocuView.');
  }
  else if (s.status === 'error') toast("Couldn't check for updates right now.");
  else if (s.status === 'unsupported') toast(api.platform === 'linux' ? 'Automatic updates work in the AppImage version.' : 'Automatic updates work in the installed version.');
});
api.update.onInstalled(() => { $('#updated-card').hidden = false; $('#b-updated-ok').focus({ preventScroll: true }); });
$('#b-updated-ok').addEventListener('click', () => { $('#updated-card').hidden = true; });

// ---------------------------------------------------------------- support / donate
const UPI_ID = 'subhamkumarprusty582-1@okicici';
const donateDlg = $('#donate-dialog');
const donatePrompt = $('#donate-prompt');
function openDonate() { donatePrompt.hidden = true; if (!donateDlg.open) donateDlg.showModal(); $('#b-copy-upi').focus({ preventScroll: true }); }
document.querySelectorAll('[data-donate]').forEach((b) => b.addEventListener('click', openDonate));
$('#b-donate-close').addEventListener('click', () => donateDlg.close());
donateDlg.addEventListener('click', (e) => { if (e.target === donateDlg) donateDlg.close(); });
$('#b-copy-upi').addEventListener('click', async () => {
  let ok = false;
  try { ok = await api.copyText(UPI_ID); } catch { /* fall back below */ }
  if (!ok) { try { await navigator.clipboard.writeText(UPI_ID); ok = true; } catch { /* ignore */ } }
  const b = $('#b-copy-upi'), label = b.querySelector('span');
  label.textContent = ok ? 'Copied' : 'Select and copy';
  b.querySelector('use').setAttribute('href', ok ? '#i-check' : '#i-copy');
  clearTimeout(openDonate.t);
  openDonate.t = setTimeout(() => { label.textContent = 'Copy'; b.querySelector('use').setAttribute('href', '#i-copy'); }, 1800);
});
// A gentle, rare nudge: at most twice, only on Home, after you have opened 15 and then 60 documents.
function maybeAskSupport() {
  if (state.view !== 'home' || !donatePrompt.hidden || donateDlg.open || !$('#updated-card').hidden) return;
  const asked = settings.asked || 0;
  if (asked >= 2 || (settings.opens || 0) < (asked ? 60 : 15)) return;
  settings.asked = asked + 1; saveSettings();
  donatePrompt.hidden = false;
}
$('#b-prompt-later').addEventListener('click', () => { donatePrompt.hidden = true; });
$('#b-prompt-support').addEventListener('click', openDonate);

// ---------------------------------------------------------------- feedback
const feedback = initFeedback({ api, $, settings, saveSettings, toast });

// ---------------------------------------------------------------- Android (phone) behaviour; does nothing on Windows and Linux
// "Back" (button or gesture) closes the topmost thing: dialog, find bar, full screen, the document, then the page.
window.__dvHandleBack = () => {
  const dlg = document.querySelector('dialog[open]');
  if (dlg) { dlg.close(); return true; }
  if (!$('#findbar').hidden) { closeFind(); return true; }
  if (state.fs) { api.setFullscreen(false); return true; }
  if (state.view === 'doc') { closeDoc(); return true; }
  if (state.view !== 'home') { showView('home'); return true; }
  return false;
};
$('#b-back').addEventListener('click', closeDoc);
if (api.platform === 'android') {
  $('.dz-text small').textContent = 'Pick a PDF, Word, Excel, PowerPoint, e-book or any other supported file from your phone.';
  $('#shortcut-list').hidden = true; if ($('#shortcut-list').previousElementSibling) $('#shortcut-list').previousElementSibling.hidden = true;
  $('#b-donate-upi').hidden = false;
  $('#b-donate-upi').addEventListener('click', () => api.openExternal(`upi://pay?pa=${UPI_ID}&pn=${encodeURIComponent('Subham Kumar Prusty')}&cu=INR&tn=DocuView`));
  if (api.recovered) setTimeout(() => toast('DocuView ran out of memory and restarted. Try a smaller zoom or a lighter file.', 9000), 600);
  // ---- update dialog (check on start, same dialog when you press "Check for updates")
  const upd = $('#update-dialog');
  const cleanNotes = (raw) => {
    let t = String(raw || '').replace(/\r/g, '');
    const m = t.match(/^#{1,3}[^\n]*what.?s new[^\n]*\n([\s\S]*?)(?=^#{1,3}\s|^---|$(?![\s\S]))/im);
    if (m) t = m[1];
    t = t.replace(/<[^>]*>/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .split('\n').filter((l) => !/^\s*(\||>|---|\*\*\*)/.test(l) && !/^\s*#{1,6}\s*(updating|downloads?)\b/i.test(l))
      .map((l) => l.replace(/^\s*#{1,6}\s*/, '').replace(/^\s*[-*]\s+/, '• ').replace(/(\*\*|__|`)/g, '').replace(/\s+$/, '')).join('\n')
      .replace(/\n{3,}/g, '\n\n').trim();
    return t.length > 900 ? `${t.slice(0, 900).replace(/\s+\S*$/, '')}…` : t;
  };
  const snooze = (v) => { try { localStorage.setItem('docuview.updSnooze', JSON.stringify({ v, t: Date.now() })); } catch { /* ignore */ } };
  const snoozed = (v) => { try { const o = JSON.parse(localStorage.getItem('docuview.updSnooze') || '{}'); return o.v === v && Date.now() - o.t < 24 * 3600 * 1000; } catch { return false; } };
  const setMsg = (t) => { $('#upd-msg').textContent = t || ''; $('#upd-msg').hidden = !t; };
  function renderUpd(s) {
    $('#upd-sub').textContent = s.status === 'ready' ? 'Everything is downloaded.' : s.status === 'downloading' ? 'Keep using the app. You can close this window.' : 'A newer version of DocuView is ready for you.';
    const chips = $('#upd-chips');
    chips.replaceChildren();
    const chip = (text, cls) => { const c = document.createElement('span'); c.className = cls; c.textContent = text; chips.append(c); };
    chip(`v${api.appVersion}`, 'upd-chip');
    const arrow = document.createElement('span'); arrow.className = 'upd-arrow'; arrow.textContent = '→'; chips.append(arrow);
    chip(`v${s.version || ''}`, 'upd-chip new');
    if (s.size) chip(mb(s.size), 'upd-chip size');
    const notes = cleanNotes(s.notes);
    $('#upd-notes').textContent = notes; $('#upd-notes').hidden = !notes;
    $('#upd-news').hidden = !notes || s.status === 'downloading';
    $('#upd-progress').hidden = s.status !== 'downloading';
    $('#upd-progress').setAttribute('aria-valuenow', String(s.percent || 0));
    const go = $('#b-upd-go'), later = $('#b-upd-later');
    go.disabled = false; setMsg('');
    if (s.status === 'downloading') {
      $('#upd-title').textContent = 'Downloading update';
      $('#upd-bar').style.width = `${s.percent || 0}%`; $('#upd-pct').textContent = `${s.percent || 0}%`;
      go.disabled = true; go.querySelector('span').textContent = 'Downloading…'; go.dataset.act = '';
      later.textContent = 'Cancel'; later.dataset.act = 'cancel';
    } else if (s.status === 'ready') {
      $('#upd-title').textContent = 'Ready to install';
      setMsg('The update is downloaded. Android will ask you to confirm the installation.');
      go.querySelector('span').textContent = 'Install'; go.dataset.act = 'install';
      later.textContent = 'Later'; later.dataset.act = 'later';
    } else {
      $('#upd-title').textContent = 'Update available';
      if (s.failed) setMsg('The download did not finish. Please check your internet connection and try again.');
      go.querySelector('span').textContent = s.failed ? 'Try again' : 'Download'; go.dataset.act = 'download';
      later.textContent = 'Later'; later.dataset.act = 'later';
    }
  }
  openUpdateDialog = (s) => {
    if (!s || !['available', 'downloading', 'ready'].includes(s.status)) return;
    if (document.querySelector('dialog[open]:not(#update-dialog)')) return;
    renderUpd(s);
    if (!upd.open) { upd.showModal(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
  };
  api.update.onStatus((s) => {
    if (!upd.open) return;
    if (['available', 'downloading', 'ready'].includes(s.status)) renderUpd(s);
    else if (s.status !== 'checking') upd.close();
  });
  $('#b-upd-later').addEventListener('click', () => {
    if ($('#b-upd-later').dataset.act === 'cancel') { api.update.cancel(); return; }
    if (lastUpdate && lastUpdate.version) snooze(lastUpdate.version);
    upd.close();
  });
  $('#b-upd-go').addEventListener('click', async () => {
    const act = $('#b-upd-go').dataset.act;
    api.haptic('confirm');
    if (act === 'download') await api.update.download();
    else if (act === 'install') { const ok = await api.update.install(); if (!ok) setMsg("Couldn't open the installer. Please try again."); }
  });
  window.addEventListener('dv-update-needperm', () => {
    if (lastUpdate && !upd.open) openUpdateDialog(lastUpdate);
    setMsg('Allow DocuView to install apps on the screen that just opened, then come back. The installation continues by itself.');
  });
  window.addEventListener('dv-update-installing', () => { if (upd.open) upd.close(); });
  window.addEventListener('dv-update-available', (e) => {
    const d = e.detail;
    if (d.auto && snoozed(d.version)) return;
    // reading a document: do not interrupt, but show the dialog as soon as you are back on a normal screen
    if (d.auto && state.view === 'doc') { noticeWaiting = true; return; }
    if (lastUpdate) openUpdateDialog(lastUpdate);
  });
  let noticeWaiting = false;
  window.addEventListener('dv-view-change', () => {
    if (!noticeWaiting || state.view === 'doc') return;
    noticeWaiting = false;
    if (lastUpdate && lastUpdate.version && !snoozed(lastUpdate.version)) openUpdateDialog(lastUpdate);
  });
  // closing the dialog with Back or a tap outside counts as "Later", so it does not come back at every check
  upd.addEventListener('close', () => {
    if (lastUpdate && ['available', 'ready'].includes(lastUpdate.status) && lastUpdate.version) snooze(lastUpdate.version);
  });
  document.querySelectorAll('#sidebar .nav').forEach((n) => n.addEventListener('click', () => api.haptic('tick')));
  // A small "3 / 12" chip while you scroll through a paged document
  const chip = $('#page-chip');
  let chipTimer = 0, chipRaf = 0;
  viewer.addEventListener('scroll', () => {
    if (state.view !== 'doc' || state.pages < 2 || chipRaf) return;
    chipRaf = requestAnimationFrame(() => {
      chipRaf = 0;
      chip.textContent = `${state.page} / ${state.pages}`;
      chip.classList.add('show');
      clearTimeout(chipTimer);
      chipTimer = setTimeout(() => chip.classList.remove('show'), 1100);
    });
  }, { passive: true });
  // Header that slides away while you read forward and comes back as soon as you scroll back (or reach the top).
  const root = document.documentElement;
  const topbar = $('#topbar');
  let tbHidden = false, lastTop = 0, acc = 0, lockUntil = 0, tbRaf = 0;
  const measure = () => { root.style.setProperty('--tb-h', String(topbar.offsetHeight)); };   // (margin does not change offsetHeight, so this is right even while hidden)
  const setBar = (hide) => {
    if (hide === tbHidden) return;
    measure();
    tbHidden = hide; acc = 0;
    root.classList.toggle('tb-hidden', hide);
    lockUntil = performance.now() + 320;     // resizing the viewer moves scrollTop a little: ignore that
  };
  window.addEventListener('dv-view-change', () => { setBar(false); lastTop = viewer.scrollTop; });
  new ResizeObserver(measure).observe(topbar);
  viewer.addEventListener('scroll', () => {
    if (tbRaf) return;
    tbRaf = requestAnimationFrame(() => {
      tbRaf = 0;
      if (state.view !== 'doc' || document.body.classList.contains('fs')) { if (tbHidden) setBar(false); return; }
      const top = viewer.scrollTop, d = top - lastTop;
      lastTop = top;
      if (performance.now() < lockUntil) return;
      if (top < 40 || !$('#findbar').hidden) { setBar(false); return; }
      const atEnd = top + viewer.clientHeight >= viewer.scrollHeight - 4;
      if (atEnd) return;                     // bouncing at the very end must not flip the header
      if (Math.sign(d) !== Math.sign(acc)) acc = 0;
      acc += d;
      if (acc > 14) setBar(true); else if (acc < -10) setBar(false);
    });
  }, { passive: true });
  // Pinch and double-tap zoom are switched off on purpose (native feel); zoom is in the toolbar buttons.
  // The app shell must never move: text selection, focus and scrollIntoView can scroll an `overflow: hidden` page,
  // which pushes the header or the bottom bar out of sight. Anything that scrolls the shell is put straight back.
  const shell = () => [document.scrollingElement, document.documentElement, document.body, $('#app'), $('#main')];
  let pinRaf = 0;
  const pin = () => {
    if (pinRaf) return;
    pinRaf = requestAnimationFrame(() => {
      pinRaf = 0;
      for (const e of shell()) if (e && (e.scrollTop || e.scrollLeft)) { e.scrollTop = 0; e.scrollLeft = 0; }
    });
  };
  window.addEventListener('scroll', (e) => {
    const t = e.target;
    if (t === document || t === document.documentElement || t === document.body || (t && (t.id === 'app' || t.id === 'main'))) pin();
  }, true);
  window.addEventListener('focusin', pin);
  window.addEventListener('resize', pin);
  window.addEventListener('orientationchange', () => { pin(); setBar(false); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { pin(); setBar(false); } });
}

// ---------------------------------------------------------------- safety net
window.addEventListener('error', (e) => console.error('Unhandled error', e.error || e.message));
window.addEventListener('unhandledrejection', (e) => { console.error('Unhandled rejection', e.reason); });

// ---------------------------------------------------------------- boot
applyTheme();
configureToolbar();
showView('home');
api.getInitialFile().then((p) => { if (p) openPath(p); });
