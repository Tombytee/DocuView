import { el } from '../util.js';

export function colName(c) {
  let s = '';
  c++;
  while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); }
  return s;
}

/**
 * Renders a spreadsheet-like grid with row virtualisation (rows are appended in chunks as you scroll).
 * model: { nrows, ncols, cell(r,c) -> {v, num}|null, colWidth(c) -> px|undefined, merges: [{s:{r,c}, e:{r,c}}] }
 */
export function mountGrid(scroller, container, model) {
  // about 6000 cells per step, so a very wide sheet is not built 250 rows at a time (250 x 1000 cells made the page freeze)
  const CHUNK = Math.max(12, Math.min(250, Math.floor(6000 / Math.max(1, model.ncols || 1))));
  if (!model.nrows || !model.ncols) {
    container.append(el('div', 'empty-msg', 'This sheet is empty.'));
    return { destroy() {} };
  }
  const table = el('table');
  const cg = el('colgroup');
  cg.append(el('col'));
  cg.firstChild.style.width = '48px';
  for (let c = 0; c < model.ncols; c++) {
    const col = el('col');
    col.style.width = (model.colWidth(c) || 80) + 'px';
    cg.append(col);
  }
  table.append(cg);
  const head = el('thead');
  const hr = el('tr');
  hr.append(el('th', 'rn', ''));
  for (let c = 0; c < model.ncols; c++) hr.append(el('th', '', colName(c)));
  head.append(hr);
  table.append(head);
  const tbody = el('tbody');
  table.append(tbody);

  const spans = new Map();
  const covered = new Set();
  for (const m of model.merges || []) {
    const rs = m.e.r - m.s.r + 1, cs = m.e.c - m.s.c + 1;
    if (rs * cs > 250000) continue;
    spans.set(`${m.s.r},${m.s.c}`, { rs, cs });
    for (let r = m.s.r; r <= m.e.r; r++)
      for (let c = m.s.c; c <= m.e.c; c++) if (r !== m.s.r || c !== m.s.c) covered.add(`${r},${c}`);
  }

  let next = 0;
  function addRows() {
    const end = Math.min(model.nrows, next + CHUNK);
    const frag = document.createDocumentFragment();
    for (let r = next; r < end; r++) {
      const tr = el('tr');
      const th = el('th', 'rn');
      th.textContent = r + 1;
      tr.append(th);
      for (let c = 0; c < model.ncols; c++) {
        const key = `${r},${c}`;
        if (covered.has(key)) continue;
        const td = el('td');
        const cell = model.cell(r, c);
        if (cell) {
          td.textContent = cell.v;
          if (cell.num) td.className = 'num';
        }
        const sp = spans.get(key);
        if (sp) { if (sp.rs > 1) td.rowSpan = sp.rs; if (sp.cs > 1) td.colSpan = sp.cs; }
        tr.append(td);
      }
      frag.append(tr);
    }
    tbody.append(frag);
    next = end;
  }

  const sentinel = el('div', 'sentinel');
  container.append(table, sentinel);

  let dead = false;
  function fill() {
    if (dead || next >= model.nrows) return;
    const vr = scroller.getBoundingClientRect();
    const sr = sentinel.getBoundingClientRect();
    if (sr.top < vr.bottom + 1500) {
      addRows();
      requestAnimationFrame(fill);
    }
  }
  const io = new IntersectionObserver(fill, { root: scroller, rootMargin: '1500px' });
  io.observe(sentinel);
  requestAnimationFrame(fill);
  return { destroy() { dead = true; io.disconnect(); } };
}
