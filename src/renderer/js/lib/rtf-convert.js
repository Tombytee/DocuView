// Minimal, dependency-free RTF -> HTML converter (pure JS, no DOM access).
// Supports: paragraphs, bold/italic/underline/strike, super/subscript, font size, colours,
// alignment, tabs, special characters, \uN unicode, \'hh (single-byte code pages), simple tables.
// Not supported: embedded pictures, multi-byte code pages (e.g. Shift-JIS), lists numbering, headers/footers.

const SKIP_DEST = new Set([
  'fonttbl', 'stylesheet', 'info', 'pict', 'shppict', 'nonshppict', 'header', 'footer', 'headerl', 'headerr',
  'headerf', 'footerl', 'footerr', 'footerf', 'listtable', 'listoverridetable', 'revtbl', 'generator',
  'xmlnstbl', 'themedata', 'colorschememapping', 'latentstyles', 'datastore', 'rsidtbl', 'mmathPr',
  'fldinst', 'objdata', 'private', 'pgptbl', 'bkmkstart', 'bkmkend', 'xe', 'tc', 'footnote', 'shpinst',
  'sp', 'template', 'falt', 'panose', 'blipuid', 'wgrffmtfilter',
]);

const SPECIAL = {
  emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’',
  ldblquote: '“', rdblquote: '”', emspace: ' ', enspace: ' ', qmspace: ' ', tab: ' ',
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function rtfToHtml(src) {
  const n = src.length;
  let i = 0;
  const stack = [];
  let st = { b: 0, i: 0, u: 0, strike: 0, fs: 0, cf: 0, sup: 0, sub: 0, align: '', skip: false, dest: '', uc: 1 };
  const colors = [];
  let cc = { r: 0, g: 0, b: 0, any: false };
  let cp = 1252;
  const decoders = {};
  let pendingSkip = 0;
  let hasPict = false;

  const blocks = [];
  let curRuns = [];
  let runBuf = '';
  let runSt = null;
  let inTable = false;
  let cellParas = [];
  let row = [];
  let tableRows = [];

  const decode = (byte) => {
    try {
      const key = cp >= 1250 && cp <= 1258 ? `windows-${cp}` : 'windows-1252';
      decoders[key] = decoders[key] || new TextDecoder(key);
      return decoders[key].decode(Uint8Array.of(byte));
    } catch { return String.fromCharCode(byte); }
  };

  function flushRun() {
    if (!runBuf) return;
    let h = esc(runBuf);
    const s = runSt;
    const css = [];
    if (s.fs) css.push(`font-size:${s.fs / 2}pt`);
    if (s.cf && colors[s.cf]) css.push(`color:${colors[s.cf]}`);
    if (s.b) h = `<b>${h}</b>`;
    if (s.i) h = `<i>${h}</i>`;
    if (s.u) h = `<u>${h}</u>`;
    if (s.strike) h = `<s>${h}</s>`;
    if (s.sup) h = `<sup>${h}</sup>`;
    if (s.sub) h = `<sub>${h}</sub>`;
    if (css.length) h = `<span style="${css.join(';')}">${h}</span>`;
    curRuns.push(h);
    runBuf = '';
  }

  function emit(text) {
    if (st.skip || st.dest) return;
    const sig = `${st.b}${st.i}${st.u}${st.strike}${st.fs}${st.cf}${st.sup}${st.sub}`;
    if (!runSt || runSt.sig !== sig) {
      flushRun();
      runSt = { sig, b: st.b, i: st.i, u: st.u, strike: st.strike, fs: st.fs, cf: st.cf, sup: st.sup, sub: st.sub };
    }
    runBuf += text;
  }

  function emitTable() {
    if (!tableRows.length) return;
    const body = tableRows
      .map((r) => `<tr>${r.map((c) => `<td>${c || '&nbsp;'}</td>`).join('')}</tr>`)
      .join('');
    blocks.push(`<table>${body}</table>`);
    tableRows = [];
  }

  function flushPara() {
    flushRun();
    const html = curRuns.join('');
    curRuns = [];
    if (inTable) { cellParas.push(html); return; }
    emitTable();
    const style = st.align ? ` style="text-align:${st.align}"` : '';
    blocks.push(`<p${style}>${html || '<br>'}</p>`);
  }

  function endCell() {
    flushRun();
    cellParas.push(curRuns.join(''));
    curRuns = [];
    row.push(cellParas.filter((x) => x !== '').join('<br>'));
    cellParas = [];
  }

  function endRow() {
    if (curRuns.length || runBuf) endCell();
    if (row.length) tableRows.push(row);
    row = [];
    inTable = false;
  }

  function control(word, param) {
    if (SKIP_DEST.has(word)) {
      if (word === 'pict' || word === 'shppict') hasPict = true;
      st.skip = true;
      return;
    }
    if (st.dest === 'colortbl') {
      if (word === 'red') { cc.r = param; cc.any = true; }
      else if (word === 'green') { cc.g = param; cc.any = true; }
      else if (word === 'blue') { cc.b = param; cc.any = true; }
      return;
    }
    if (st.skip) return;
    switch (word) {
      case 'colortbl': st.dest = 'colortbl'; cc = { r: 0, g: 0, b: 0, any: false }; break;
      case 'ansicpg': cp = param; break;
      case 'uc': st.uc = param; break;
      case 'par': case 'sect': flushPara(); break;
      case 'pard': st.align = ''; break;
      case 'plain': st.b = st.i = st.u = st.strike = st.fs = st.cf = st.sup = st.sub = 0; break;
      case 'b': st.b = param === 0 ? 0 : 1; break;
      case 'i': st.i = param === 0 ? 0 : 1; break;
      case 'ul': case 'uld': case 'uldb': case 'ulw': st.u = param === 0 ? 0 : 1; break;
      case 'ulnone': st.u = 0; break;
      case 'strike': st.strike = param === 0 ? 0 : 1; break;
      case 'super': st.sup = 1; st.sub = 0; break;
      case 'sub': st.sub = 1; st.sup = 0; break;
      case 'nosupersub': st.sup = st.sub = 0; break;
      case 'fs': st.fs = param || 0; break;
      case 'cf': st.cf = param || 0; break;
      case 'qc': st.align = 'center'; break;
      case 'qr': st.align = 'right'; break;
      case 'qj': st.align = 'justify'; break;
      case 'ql': st.align = ''; break;
      case 'line': flushRun(); curRuns.push('<br>'); break;
      case 'trowd': case 'intbl': inTable = true; break;
      case 'cell': endCell(); break;
      case 'row': endRow(); break;
      case 'u': {
        const code = param < 0 ? param + 65536 : param;
        emit(String.fromCharCode(code));
        pendingSkip = st.uc;
        break;
      }
      default:
        if (SPECIAL[word]) emit(SPECIAL[word]);
    }
  }

  while (i < n) {
    const ch = src[i];
    if (ch === '{') {
      stack.push(st);
      st = { ...st };
      i++;
    } else if (ch === '}') {
      if (st.dest === 'colortbl' && cc.any) { colors.push(`rgb(${cc.r},${cc.g},${cc.b})`); }
      if (stack.length) st = stack.pop();
      i++;
    } else if (ch === '\\') {
      const nx = src[i + 1];
      if (nx === undefined) break;
      if (nx === '\\' || nx === '{' || nx === '}') {
        if (pendingSkip > 0) pendingSkip--; else emit(nx);
        i += 2;
      } else if (nx === "'") {
        const byte = parseInt(src.substr(i + 2, 2), 16);
        if (pendingSkip > 0) pendingSkip--;
        else if (!Number.isNaN(byte)) emit(decode(byte));
        i += 4;
      } else if (nx === '*') {
        st.skip = true;
        i += 2;
      } else if (nx === '~') { emit(' '); i += 2; }
      else if (nx === '_') { emit('‑'); i += 2; }
      else if (nx === '-') { i += 2; }
      else if (nx === '\n' || nx === '\r') { control('par', 0); i += 2; }
      else if (/[a-zA-Z]/.test(nx)) {
        let j = i + 1;
        while (j < n && /[a-zA-Z]/.test(src[j])) j++;
        const word = src.slice(i + 1, j);
        let k = j;
        if (src[k] === '-') k++;
        while (k < n && /[0-9]/.test(src[k])) k++;
        const hasParam = k > j && /[0-9]/.test(src[k - 1]);
        const param = hasParam ? parseInt(src.slice(j, k), 10) : undefined;
        if (src[k] === ' ') k++;
        control(word, param);
        i = k;
      } else {
        i += 2;
      }
    } else if (ch === '\r' || ch === '\n') {
      i++;
    } else {
      if (st.dest === 'colortbl') {
        if (ch === ';') { colors.push(cc.any ? `rgb(${cc.r},${cc.g},${cc.b})` : null); cc = { r: 0, g: 0, b: 0, any: false }; }
      } else if (pendingSkip > 0) {
        pendingSkip--;
      } else {
        emit(ch);
      }
      i++;
    }
  }
  flushRun();
  if (curRuns.length) flushPara();
  emitTable();
  return { html: blocks.join('\n'), hasPict };
}
