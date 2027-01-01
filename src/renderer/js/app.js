import { UserError, esc, el } from './util.js';
import { initFeedback } from './feedback-ui.js';
import { createPlaces } from './lib/places.js';
import { createPins } from './lib/pins.js';
import { createSnow } from './lib/snow.js';
import { createIce } from './lib/ice.js';
import { initPalette, initDetails } from './extras.js';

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
  ['Open file', 'Ctrl+O'], ['Command palette', 'Ctrl+K'], ['Find', 'Ctrl+F'], ['Next / previous match', 'F3 / Shift+F3'],
  ['Zoom in / out', 'Ctrl++ / Ctrl+-'], ['Fit width', 'Ctrl+0'], ['Fit page', 'Ctrl+9'], ['Actual size', 'Ctrl+1'],
  ['Next / previous page', 'Ctrl+↓ / Ctrl+↑'], ['First / last page', 'Ctrl+Home / Ctrl+End'], ['Go to page', 'Ctrl+G'],
  ['Rotate right / left', 'Ctrl+R / Ctrl+Shift+R'], ['Full screen', 'F11'], ['Toggle dark theme', 'Ctrl+Shift+D'],
  ['Document details', 'Ctrl+I'], ['Close document', 'Ctrl+W'], ['Settings', 'Ctrl+,'], ['Send feedback', 'F1'], ['Back / close find', 'Esc'],
];
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

// ---------------------------------------------------------------- settings & theme
const defaults = { theme: 'system', zoom: 'fit', invert: false, motion: !!api.lowEnd, winter: true, resume: true, opens: 0, asked: 0 }; // low-end PCs start with reduced motion
let settings = { ...defaults };
try { Object.assign(settings, JSON.parse(localStorage.getItem('docuview.settings') || '{}')); } catch { /* ignore */ }
const saveSettings = () => { try { localStorage.setItem('docuview.settings', JSON.stringify(settings)); } catch { /* ignore */ } };
// Small lists that stay on this computer: where you stopped reading, and the files you pinned.
const store = {
  getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};
const places = createPlaces(store);
const pins = createPins(store);
const mq = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const dark = settings.theme === 'system' ? mq.matches : settings.theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.classList.toggle('invert-docs', !!settings.invert);
  document.body.classList.toggle('reduce-motion', !!settings.motion);
  api.setTheme(dark ? 'dark' : 'light');
  if (typeof updateWinter === 'function') updateWinter(true);
}
mq.addEventListener('change', applyTheme);

// ---------------------------------------------------------------- state
document.documentElement.dataset.platform = api.platform || 'win32'; // CSS adapts the window chrome per OS
const state = { view: 'home', file: null, kind: '', ctrl: null, zoom: 1, mode: 'fixed', pages: 1, page: 1, fs: false };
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
const dirOf = (p) => { const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')); return i < 0 ? '' : p.slice(0, i); };
function ago(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  if (s < 172800) return 'Yesterday';
  return new Date(t).toLocaleDateString();
}

// ---------------------------------------------------------------- winter effects
// Snow falls along the top of the window while it is switched on (the default), the window is visible and you are not
// reading a document, so it never drifts over text. The "Browse files" button wears ice that cracks and shatters when
// clicked, then freezes again. All of it costs nothing when it is off: no animation loop is running, no frost is drawn.
const snowCanvas = $('#snow');
const osReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const snow = createSnow(snowCanvas, { isDark: () => document.documentElement.dataset.theme === 'dark', light: () => !!api.lowEnd || !!settings.motion });
// 'full' = every effect, 'static' = frost only, nothing moves (reduced motion, or the Reduce motion setting, which low-end PCs start with)
const ice = createIce({ level: () => (settings.winter === false ? 'off' : osReduced.matches || settings.motion ? 'static' : 'full') });
let snowStopTimer = 0;
function updateWinter(themeChanged) {
  ice.sync();
  const want = settings.winter !== false && !osReduced.matches && !document.hidden && state.view !== 'doc';
  if (themeChanged) snow.refreshTheme();
  const btn = $('#b-winter');
  btn.setAttribute('aria-pressed', String(settings.winter !== false));
  btn.title = settings.winter !== false ? 'Winter effects: on' : 'Winter effects: off';
  clearTimeout(snowStopTimer);
  if (want) { snow.start(); void snowCanvas.offsetWidth; snowCanvas.classList.add('on'); }   // (no delayed callback: a quick off after on must win)
  else { snowCanvas.classList.remove('on'); snowStopTimer = setTimeout(() => snow.stop(), 500); }   // fade out first, then stop
}
function setWinter(on, say) {
  settings.winter = on;
  saveSettings();
  $('#s-winter').checked = on;
  updateWinter();
  if (say) toast(on ? (state.view === 'doc' ? 'Winter effects on. Snow rests while you read.' : 'Winter effects on') : 'Winter effects off');
}
$('#b-winter').addEventListener('click', () => setWinter(settings.winter === false, true));
$('#s-winter').addEventListener('change', (e) => setWinter(e.target.checked, false));
document.addEventListener('visibilitychange', () => updateWinter());
osReduced.addEventListener('change', () => updateWinter());

// ---------------------------------------------------------------- continue where you left off
// The place (page or scroll position, zoom) is saved while you read and when you leave the document, and used the
// next time the same file opens. It never saves while a document is still opening, so a half-loaded page cannot
// overwrite a good place.
let placeReady = false, saveTimer = 0;
function scheduleSave() {
  if (!placeReady || !settings.resume) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(savePlace, 500);
}
function savePlace() {
  clearTimeout(saveTimer);
  const f = state.file, c = state.ctrl;
  if (!placeReady || !settings.resume || !f || !c || state.view !== 'doc' || !viewer.clientHeight) return;
  const range = viewer.scrollHeight - viewer.clientHeight;
  const ratio = range > 0 ? Math.min(1, Math.max(0, viewer.scrollTop / range)) : 0;
  const page = c.goto && state.pages > 1 ? state.page : 1;
  if (page <= 1 && ratio < 0.01) { places.remove(f.path); return; }   // back at the top: nothing to remember
  places.set(f.path, { page, ratio, zoom: c.zoomable ? state.zoom : 1, mode: c.zoomable ? state.mode : 'width', size: f.size });
}
const PLACE_UNIT = { sheet: 'sheet', pptx: 'slide', epub: 'section' };
function restorePlace(place, token) {
  placeReady = false;
  clearTimeout(saveTimer);
  const ready = (ms) => setTimeout(() => { if (token === openSeq) placeReady = true; }, ms);
  const c = state.ctrl;
  if (!place || !c || (place.page <= 1 && place.ratio < 0.01)) { ready(300); return; }
  if (c.goto && state.pages > 1) {
    gotoPage(place.page);
    toast(`Continued from ${PLACE_UNIT[state.kind] || 'page'} ${Math.min(place.page, state.pages)}`);
    ready(900);
    return;
  }
  // Long text is drawn in pieces, so the height can still grow: try again until it stops changing.
  let tries = 0, prev = -1;
  const step = () => {
    if (token !== openSeq || !state.ctrl) return;
    const max = viewer.scrollHeight - viewer.clientHeight;
    viewer.scrollTop = Math.round(place.ratio * Math.max(0, max));
    if (++tries < 8 && max !== prev) { prev = max; setTimeout(step, 120); return; }
    if (viewer.scrollTop > 0) toast('Continued from where you left off');
    ready(500);
  };
  step();
}
viewer.addEventListener('scroll', scheduleSave, { passive: true });
window.addEventListener('pagehide', savePlace);
document.addEventListener('visibilitychange', () => { if (document.hidden) savePlace(); });

// ---------------------------------------------------------------- views
function showView(name) {
  if (state.view === 'doc' && name !== 'doc') savePlace();
  state.view = name;
  updateWinter();
  for (const v of ['home', 'recent', 'settings', 'doc']) $('#view-' + v).hidden = v !== name;
  document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  if (name !== 'home') $('#donate-prompt').hidden = true;
  else setTimeout(maybeAskSupport, 1800);
  $('#toolbar').hidden = name !== 'doc';
  $('#doc-title').textContent = name === 'doc' && state.file ? state.file.name : 'DocuView';
  if (name === 'home' || name === 'recent') renderRecent();
  if (name === 'settings') updatePlacesInfo();
  if (name === 'doc') viewer.focus({ preventScroll: true });
  api.setDocOpen(name === 'doc' && !!state.ctrl);
}

let recentQuery = '';
let renderSeq = 0;
let recentCache = [];
const matchesQuery = (r) => {
  const words = recentQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const t = (r.name + ' ' + r.path).toLowerCase();
  return words.every((w) => t.includes(w));
};

function togglePin(r) {
  const res = pins.toggle({ path: r.path, name: r.name, ext: r.ext, size: r.size });
  toast(res === null ? 'You can pin up to 30 files. Unpin one first.' : res ? 'Pinned to the top' : 'Unpinned');
  renderRecent();
}

function recentRow(r) {
  const n = el('div', 'row');
  n.tabIndex = 0;
  const pinned = pins.has(r.path);
  const meta = (pinned ? 'Pinned · ' : '') + (r.openedAt ? ago(r.openedAt) + ' · ' : '') + fmtSize(r.size || 0);
  n.innerHTML = `<div class="badge ${kindBadge(r.ext)}">${esc(r.ext.slice(0, 4))}</div>
    <div class="meta"><b>${esc(r.name)}</b><small>${esc(dirOf(r.path))}</small><small>${esc(meta)}</small></div>`;
  const go = () => openPath(r.path);
  n.addEventListener('click', go);
  n.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === n) go(); });   // Enter on a button inside the row is that button's own
  const pb = el('button', 'ghost pin-btn', '<svg class="i"><use href="#i-pin"/></svg>');
  pb.title = pinned ? 'Unpin' : 'Pin to the top';
  pb.setAttribute('aria-label', pb.title);
  pb.setAttribute('aria-pressed', String(pinned));
  pb.addEventListener('click', (e) => { e.stopPropagation(); togglePin(r); });
  n.append(pb);
  return n;
}

async function renderRecent() {
  const seq = ++renderSeq;
  const list = await api.recent.get();
  if (seq !== renderSeq) return;                         // a newer render is already on its way
  const pinList = pins.list();
  const pinnedPaths = new Set(pinList.map((p) => p.path));
  const byPath = new Map(list.map((r) => [r.path, r]));
  const pinnedRows = pinList.map((p) => ({ ...p, ...(byPath.get(p.path) || {}) }));   // fresh size and time win when known
  const unpinned = list.filter((r) => !pinnedPaths.has(r.path));
  recentCache = [...pinnedRows, ...unpinned];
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
  recentCache.filter((r) => !state.file || r.path !== state.file.path).slice(0, 8).forEach((r) => home.append(recentRow(r)));
  if (!home.children.length) home.append(el('div', 'empty-msg', 'Documents you open will show up here.'));
  const full = $('#recent-list');
  full.replaceChildren();
  const pr = pinnedRows.filter(matchesQuery), ur = unpinned.filter(matchesQuery);
  if (pr.length) {
    full.append(el('div', 'list-label', 'Pinned'));
    pr.forEach((r) => full.append(recentRow(r)));
  }
  if (ur.length) {
    if (pr.length) full.append(el('div', 'list-label', 'Recent'));
    ur.forEach((r) => {
      const row = recentRow(r);
      const x = el('button', 'ghost', '<svg class="i"><use href="#i-x"/></svg>');
      x.title = 'Remove from list';
      x.setAttribute('aria-label', 'Remove from list');
      x.addEventListener('click', async (e) => { e.stopPropagation(); await api.recent.remove(r.path); renderRecent(); });
      row.append(x);
      full.append(row);
    });
  }
  if (!pr.length && !ur.length) full.append(el('div', 'empty-msg', recentQuery.trim() ? 'No files match your search.' : 'No recent files yet.'));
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
  savePlace();
  placeReady = false;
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
      if (m.includes('NOT_FOUND')) { toast(pins.has(p) ? 'That file was not found. Unpin it to remove it from the list.' : 'That file no longer exists.'); await api.recent.remove(p); renderRecent(); return; }
      if (m.includes('TOO_LARGE')) { toast('That file is larger than 600 MB and cannot be opened.'); return; }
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
    setPage(n) { state.page = n; updatePageUI(); scheduleSave(); },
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
    state.kind = kind;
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
    const place = settings.resume ? places.get(file.path, file.size) : null;
    if (ctrl.zoomable) {
      const fitWidth = () => setZoom(Math.min(ctrl.fit('width'), ctrl.maxAutoZoom || 1.25), 'width');
      if (place && place.mode === 'fixed') setZoom(place.zoom, 'fixed');
      else if (place && place.mode === 'page') fit('page');
      else if ((place && place.mode === 'width') || settings.zoom === 'fit') fitWidth();
      else setZoom(1, 'fixed');
    }
    restorePlace(place, token);
    await api.recent.add({ path: file.path, name: file.name, ext: file.ext, size: file.size });
    settings.opens = (settings.opens || 0) + 1; saveSettings();
    viewer.focus({ preventScroll: true });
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
  state.kind = '';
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
$('#b-clear-recent').addEventListener('click', async () => {
  await api.recent.clear();
  renderRecent();
  if (pins.list().length) toast('Recent files cleared. Your pinned files were kept.');
});
$('#recent-q').addEventListener('input', (e) => { recentQuery = e.target.value; renderRecent(); });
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
$('#s-resume').checked = settings.resume !== false;
$('#s-winter').checked = settings.winter !== false;
$('#s-theme').addEventListener('change', (e) => { settings.theme = e.target.value; saveSettings(); applyTheme(); });
$('#s-zoom').addEventListener('change', (e) => { settings.zoom = e.target.value; saveSettings(); });
$('#s-invert').addEventListener('change', (e) => { settings.invert = e.target.checked; saveSettings(); applyTheme(); });
$('#s-motion').addEventListener('change', (e) => { settings.motion = e.target.checked; saveSettings(); applyTheme(); });
$('#s-resume').addEventListener('change', (e) => { settings.resume = e.target.checked; saveSettings(); if (!settings.resume) clearTimeout(saveTimer); });
function updatePlacesInfo() {
  const n = places.count();
  $('#places-info').textContent = n ? `${n} document${n === 1 ? '' : 's'} remembered on this computer.` : 'Nothing saved yet.';
  $('#b-clear-places').disabled = !n;
}
$('#b-clear-places').addEventListener('click', () => { places.clear(); updatePlacesInfo(); toast('Saved places cleared.'); });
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
let rz = 0;
window.addEventListener('resize', () => {
  clearTimeout(rz);
  rz = setTimeout(() => { if (state.view === 'doc' && state.mode !== 'fixed') fit(state.mode); }, 150);
});

// keyboard
window.addEventListener('keydown', (e) => {
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key;
  const handled = () => { e.preventDefault(); e.stopPropagation(); };
  if (ctrl && !e.shiftKey && !e.altKey && k.toLowerCase() === 'k') {       // the palette opens and closes with the same keys
    if (palette.isOpen) { handled(); palette.close(); return; }
    if (!document.querySelector('dialog[open]')) { handled(); openPalette(); }
    return;
  }
  if (document.querySelector('dialog[open]')) return; // dialogs handle their own keys (Esc closes them)
  const inDoc = state.view === 'doc' && state.ctrl;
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
    if (e.target && e.target.id === 'recent-q' && e.target.value) { handled(); e.target.value = ''; recentQuery = ''; renderRecent(); return; }
    if (!$('#findbar').hidden) return handled(), closeFind();
    if (state.fs) return handled(), api.setFullscreen(false);
    if (state.view !== 'doc') return handled(), showView(state.file ? 'doc' : 'home');
    return;
  }
  if (ctrl && k.toLowerCase() === 'f' && state.view === 'recent') return handled(), $('#recent-q').focus(), $('#recent-q').select();
  if (!inDoc) return;
  if (ctrl && !e.shiftKey && k.toLowerCase() === 'i') return handled(), openDetails();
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
function updateText(s) {
  switch (s.status) {
    case 'checking': return 'Checking for updates…';
    case 'uptodate': return 'DocuView is up to date.';
    case 'downloading': return `Downloading version ${s.version || ''} in the background… ${s.percent || 0}%`;
    case 'ready': return `Version ${s.version} is ready. Press Install update, or it installs automatically when you close DocuView.`;
    case 'installing': return 'Installing the update. DocuView will restart in a moment…';
    case 'error': return "Couldn't check for updates. Please check your internet connection.";
    case 'unsupported': return api.platform === 'linux'
      ? 'Automatic updates work in the AppImage version. For the .deb package, download the new version from the website.'
      : 'Automatic updates work in the installed version of DocuView.';
    default: return 'Updates download automatically and install when you close DocuView.';
  }
}
function renderUpdate(s) {
  if (!s) return;
  const btn = $('#b-check-update'), ready = s.status === 'ready', busy = s.status === 'installing';
  $('#update-status').textContent = updateText(s);
  btn.dataset.mode = ready || busy ? 'install' : 'check';
  btn.disabled = s.status === 'checking' || s.status === 'downloading' || busy;
  btn.classList.toggle('primary', ready || busy); btn.classList.toggle('tonal', !(ready || busy));
  btn.querySelector('span').textContent = busy ? 'Installing…' : ready ? 'Install update' : 'Check for updates';
  btn.querySelector('use').setAttribute('href', ready || busy ? '#i-download' : '#i-sync');
}
api.update.onStatus(renderUpdate);
api.update.state().then(renderUpdate);
$('#b-check-update').addEventListener('click', async () => {
  if ($('#b-check-update').dataset.mode === 'install') {
    // The user asked for it: close DocuView, install, and start the new version.
    const ok = await api.update.install();
    if (!ok) toast("Couldn't start the installation. It will install when you close DocuView.");
    return;
  }
  const s = await api.update.check();
  renderUpdate(s);
  if (s.status === 'uptodate') toast('DocuView is up to date.');
  else if (s.status === 'downloading') toast('Update found. Downloading in the background.');
  else if (s.status === 'ready') toast('Update is ready. It installs when you close DocuView.');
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

// ---------------------------------------------------------------- document details and command palette
const TYPE_NAMES = {
  pdf: 'PDF document', docx: 'Word document', docm: 'Word document (macros)', dotx: 'Word template', doc: 'Word document (older format)',
  rtf: 'Rich Text document', odt: 'OpenDocument text', xlsx: 'Excel workbook', xlsm: 'Excel workbook (macros)', xls: 'Excel workbook (older format)',
  ods: 'OpenDocument spreadsheet', csv: 'CSV table', tsv: 'Tab-separated table', pptx: 'PowerPoint presentation', ppsx: 'PowerPoint slide show',
  odp: 'OpenDocument presentation', txt: 'Text file', md: 'Markdown document', html: 'Web page', htm: 'Web page', xml: 'XML file', json: 'JSON file',
  epub: 'E-book', png: 'PNG image', jpg: 'JPEG image', jpeg: 'JPEG image', gif: 'GIF image', webp: 'WebP image', svg: 'SVG image',
};
const UNIT_LABEL = { sheet: 'Sheets', pptx: 'Slides', epub: 'Sections' };
const details = initDetails({ $ });
function openDetails() {
  const f = state.file, c = state.ctrl;
  if (!f || state.view !== 'doc') return;
  const rows = [
    ['Name', f.name],
    ['Type', TYPE_NAMES[f.ext] || (f.ext ? '.' + f.ext.toUpperCase() + ' file' : 'File')],
    ['Size', `${fmtSize(f.size)} (${f.size.toLocaleString()} bytes)`],
  ];
  if (c && c.goto && state.pages > 1) rows.push([UNIT_LABEL[state.kind] || 'Pages', String(state.pages)]);
  if (c && c.zoomable) rows.push(['Zoom', Math.round(state.zoom * 100) + '%']);
  rows.push(['Location', dirOf(f.path) || f.path]);
  details.open(rows);
}

function paletteItems() {
  const items = [];
  const add = (group, label, icon, run, o = {}) => items.push({ group, label, icon, run, keys: o.keys, hint: o.hint, text: `${label} ${o.kw || ''} ${o.hint || ''}` });
  const c = state.ctrl, f = state.file;
  if (f && c && state.view === 'doc') {
    add('Document', 'Find in document', 'i-search', openFind, { keys: 'Ctrl+F', kw: 'search text' });
    if (c.zoomable) {
      add('Document', 'Zoom in', 'i-zin', () => zoomStep(1), { keys: 'Ctrl++', kw: 'bigger larger' });
      add('Document', 'Zoom out', 'i-zout', () => zoomStep(-1), { keys: 'Ctrl+-', kw: 'smaller' });
      add('Document', 'Fit width', 'i-fitw', () => fit('width'), { keys: 'Ctrl+0' });
      add('Document', 'Fit page', 'i-fitp', () => fit('page'), { keys: 'Ctrl+9', kw: 'whole page' });
      add('Document', 'Actual size (100%)', 'i-zin', () => setZoom(1), { keys: 'Ctrl+1', kw: 'reset zoom' });
    }
    if (c.rotate) {
      add('Document', 'Rotate right', 'i-rot', () => rotate(90), { keys: 'Ctrl+R', kw: 'turn clockwise' });
      add('Document', 'Rotate left', 'i-rot', () => rotate(-90), { keys: 'Ctrl+Shift+R', kw: 'turn counterclockwise' });
    }
    if (c.goto && state.pages > 1) add('Document', 'Go to page…', 'i-file', () => { $('#page-input').focus(); $('#page-input').select(); }, { keys: 'Ctrl+G', kw: 'jump slide sheet' });
    add('Document', 'Full screen', 'i-full', toggleFullscreen, { keys: 'F11', kw: 'reading mode' });
    add('Document', 'Document details', 'i-info', openDetails, { keys: 'Ctrl+I', kw: 'info properties size location' });
    add('Document', pins.has(f.path) ? 'Unpin this document' : 'Pin this document', 'i-pin', () => togglePin(f), { kw: 'favorite keep top' });
    add('Document', 'Close document', 'i-x', closeDoc, { keys: 'Ctrl+W' });
  }
  add('App', 'Open a file…', 'i-open', chooseFile, { keys: 'Ctrl+O', kw: 'browse' });
  add('App', 'Go to Home', 'i-home', () => showView('home'));
  add('App', 'Go to Recent files', 'i-clock', () => showView('recent'), { kw: 'history' });
  add('App', 'Go to Settings', 'i-settings', () => showView('settings'), { keys: 'Ctrl+,', kw: 'preferences options' });
  add('App', 'Switch light or dark theme', 'i-settings', () => { settings.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; $('#s-theme').value = settings.theme; saveSettings(); applyTheme(); }, { keys: 'Ctrl+Shift+D', kw: 'dark mode night appearance' });
  const upd = $('#b-check-update');
  add('App', settings.winter === false ? 'Turn winter effects on' : 'Turn winter effects off', 'i-snow', () => setWinter(settings.winter === false, true), { kw: 'snow snowfall christmas animation' });
  add('App', upd.dataset.mode === 'install' ? 'Install update' : 'Check for updates', 'i-sync', () => upd.click(), { kw: 'upgrade version' });
  add('App', 'Send feedback or report a problem', 'i-chat', () => feedback.open({}), { keys: 'F1', kw: 'bug suggestion help' });
  add('App', 'Support DocuView', 'i-heart', openDonate, { kw: 'donate tip upi' });
  const here = f && f.path;
  recentCache.filter((r) => r.path !== here).forEach((r) => items.push({
    group: 'Files', label: r.name, icon: pins.has(r.path) ? 'i-pin' : 'i-file', hint: dirOf(r.path), run: () => openPath(r.path), text: `${r.name} ${r.path}`,
  }));
  return items;
}
const palette = initPalette({ $, getItems: paletteItems });
async function openPalette() {
  if (palette.isOpen) return;
  try { recentCache = [...pins.list().map((p) => ({ ...p })), ...(await api.recent.get()).filter((r) => !pins.has(r.path))]; } catch { /* use the last list */ }
  if (!document.querySelector('dialog[open]')) palette.open();
}

// ---------------------------------------------------------------- safety net
window.addEventListener('error', (e) => console.error('Unhandled error', e.error || e.message));
window.addEventListener('unhandledrejection', (e) => { console.error('Unhandled rejection', e.reason); });

// ---------------------------------------------------------------- boot
applyTheme();
configureToolbar();
showView('home');
api.getInitialFile().then((p) => { if (p) openPath(p); });
