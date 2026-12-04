import { UserError, el, decodeText } from '../util.js';
import { parseDelimited, detectDelimiter } from '../lib/csv.js';
import { mountGrid } from '../lib/grid.js';

function csvModel(text, delim) {
  const rows = parseDelimited(text, delim);
  let ncols = 0;
  for (const r of rows) if (r.length > ncols) ncols = r.length;
  const widths = [];
  for (let c = 0; c < ncols; c++) {
    let max = 3;
    for (let r = 0; r < Math.min(rows.length, 150); r++) max = Math.max(max, (rows[r][c] || '').length);
    widths.push(Math.min(320, Math.max(56, max * 7 + 18)));
  }
  return {
    nrows: rows.length,
    ncols,
    cell: (r, c) => { const v = rows[r][c]; return v === undefined || v === '' ? null : { v, num: /^-?[\d.,]+%?$/.test(v) }; },
    colWidth: (c) => widths[c],
    merges: [],
  };
}

function sheetModel(XLSX, ws) {
  if (!ws || !ws['!ref']) return { nrows: 0, ncols: 0 };
  const range = XLSX.utils.decode_range(ws['!ref']);
  const cols = ws['!cols'] || [];
  return {
    nrows: range.e.r + 1,
    ncols: Math.min(range.e.c + 1, 1000),
    cell(r, c) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell || cell.v === undefined || cell.v === null) return null;
      const v = cell.w !== undefined ? cell.w : String(cell.v);
      return { v, num: cell.t === 'n' };
    },
    colWidth(c) {
      const d = cols[c];
      if (!d) return 80;
      if (d.wpx) return Math.min(500, Math.max(24, d.wpx));
      if (d.wch) return Math.min(500, Math.max(24, Math.round(d.wch * 7 + 5)));
      return 80;
    },
    merges: ws['!merges'] || [],
  };
}

export async function render(file, viewer, ctx) {
  const XLSX = window.XLSX;
  if (!XLSX) throw new Error('Spreadsheet engine is missing (run "npm run vendor").');
  let sheets;
  if (file.ext === 'csv' || file.ext === 'tsv') {
    const text = decodeText(file.data);
    const delim = file.ext === 'tsv' ? '\t' : detectDelimiter(text);
    sheets = [{ name: file.name, build: () => csvModel(text, delim) }];
  } else {
    let wb;
    try {
      wb = XLSX.read(file.data, { type: 'array', cellStyles: true });
    } catch (e) {
      if (/password|encrypt/i.test(String(e && e.message))) {
        throw new UserError('This spreadsheet is password-protected. Password-protected Office files are not supported.', 'Protected document');
      }
      throw new UserError('This spreadsheet could not be read. It may be damaged or in an unsupported variant.');
    }
    if (!wb.SheetNames.length) throw new UserError('This workbook has no sheets.');
    sheets = wb.SheetNames.map((name) => ({ name, build: () => sheetModel(XLSX, wb.Sheets[name]) }));
  }

  viewer.classList.add('flush');
  viewer.style.overflow = 'hidden';
  const wrap = el('div', 'sheet-wrap');
  const scroller = el('div', 'sheet-scroll');
  const host = el('div', 'sheet-host');
  scroller.append(host);
  wrap.append(scroller);
  const tabs = el('div', 'sheet-tabs');
  if (sheets.length > 1) wrap.append(tabs);
  viewer.append(wrap);

  let grid = null;
  let current = 0;
  const btns = sheets.map((s, i) => {
    const b = el('button', '', '');
    b.textContent = s.name;
    b.addEventListener('click', () => show(i));
    tabs.append(b);
    return b;
  });
  function show(i) {
    if (grid) grid.destroy();
    host.replaceChildren();
    current = i;
    btns.forEach((b, k) => b.classList.toggle('on', k === i));
    scroller.scrollTop = 0;
    grid = mountGrid(scroller, host, sheets[i].build());
    ctx.setPage(i + 1);
  }
  ctx.setPages(sheets.length);
  show(0);

  return {
    zoomable: true,
    minZoom: 0.25,
    maxZoom: 4,
    applyZoom(z) { host.style.zoom = z; },
    fit() {
      const prev = host.style.zoom;
      host.style.zoom = 1;
      const w = host.scrollWidth || 1;
      host.style.zoom = prev;
      return Math.min(1, (scroller.clientWidth - 48) / w);
    },
    goto(n) { if (n >= 1 && n <= sheets.length) show(n - 1); },
    destroy() { if (grid) grid.destroy(); viewer.style.overflow = ''; },
  };
}
