// The command palette (Ctrl+K) and the "Document details" dialog. Both are plain dialogs; app.js decides what they list.
import { rank } from './lib/fuzzy.js';

const SVG = 'http://www.w3.org/2000/svg';
function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'i');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', '#' + name);
  svg.append(use);
  return svg;
}
function text(tag, cls, value) {                       // file names are shown with textContent, never as HTML
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  n.textContent = value;
  return n;
}

// getItems() returns [{ group, label, icon, run, keys?, hint?, text }] and is called every time the palette opens,
// so it always reflects what is possible right now (for example, no "Zoom in" while no document is open).
export function initPalette({ $, getItems }) {
  const dlg = $('#palette'), input = $('#pal-input'), list = $('#pal-list');
  let all = [], shown = [], active = 0;

  function setActive(i, scroll) {
    if (!shown.length) { input.removeAttribute('aria-activedescendant'); return; }
    active = (i + shown.length) % shown.length;
    list.querySelectorAll('.pal-item').forEach((n) => n.setAttribute('aria-selected', String(+n.dataset.i === active)));
    const cur = list.querySelector(`.pal-item[data-i="${active}"]`);
    if (cur) { input.setAttribute('aria-activedescendant', cur.id); if (scroll) cur.scrollIntoView({ block: 'nearest' }); }
  }

  function render(grouped) {
    list.replaceChildren();
    if (!shown.length) { list.append(text('div', 'pal-empty', 'Nothing matches. Try another word.')); input.removeAttribute('aria-activedescendant'); return; }
    let group = null;
    shown.forEach((it, i) => {
      if (grouped && it.group !== group) { group = it.group; list.append(text('div', 'pal-group', group)); }
      const n = document.createElement('div');
      n.className = 'pal-item'; n.id = 'pal-' + i; n.dataset.i = String(i);
      n.setAttribute('role', 'option');
      n.append(icon(it.icon || 'i-file'), text('span', 'pal-label', it.label));
      if (it.hint) n.append(text('small', 'pal-hint', it.hint));
      if (it.keys) n.append(text('kbd', '', it.keys));
      list.append(n);
    });
    setActive(0, false);
  }

  function refresh() {
    const q = input.value.trim();
    if (!q) {                                           // nothing typed: every command, then the latest few files
      const files = all.filter((i) => i.group === 'Files');
      shown = all.filter((i) => i.group !== 'Files').concat(files.slice(0, 6));
      render(true);
    } else {
      shown = rank(all, q, (i) => i.text).slice(0, 40);
      render(false);
    }
  }

  function run(i) {
    const it = shown[i];
    if (!it) return;
    dlg.close();
    try { it.run(); } catch (e) { console.error(e); }
  }

  input.addEventListener('input', refresh);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1, true); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1, true); }
    else if (e.key === 'Enter') { e.preventDefault(); run(active); }
    else if (e.key === 'Home' && !input.value) { e.preventDefault(); setActive(0, true); }
    else if (e.key === 'End' && !input.value) { e.preventDefault(); setActive(shown.length - 1, true); }
  });
  list.addEventListener('mousemove', (e) => {
    const n = e.target.closest && e.target.closest('.pal-item');
    if (n && +n.dataset.i !== active) setActive(+n.dataset.i, false);
  });
  list.addEventListener('click', (e) => {
    const n = e.target.closest && e.target.closest('.pal-item');
    if (n) run(+n.dataset.i);
  });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  return {
    get isOpen() { return dlg.open; },
    open() {
      if (dlg.open) return;
      all = getItems();
      input.value = '';
      refresh();
      dlg.showModal();
      input.focus();
    },
    close() { if (dlg.open) dlg.close(); },
  };
}

// rows: [[label, value], ...]. The location is plain text you can select; DocuView never copies paths for you.
export function initDetails({ $ }) {
  const dlg = $('#details-dialog');
  $('#b-details-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  return {
    open(rows) {
      const dl = $('#det-list');
      dl.replaceChildren();
      for (const [k, v] of rows) dl.append(text('dt', '', k), text('dd', '', v));
      if (!dlg.open) dlg.showModal();
      $('#b-details-close').focus({ preventScroll: true });
    },
  };
}
