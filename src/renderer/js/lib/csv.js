/** Guess the delimiter by counting candidates (outside quotes) in the first lines. */
export function detectDelimiter(text) {
  const sample = text.slice(0, 20000);
  const cands = [',', ';', '\t', '|'];
  const counts = Object.fromEntries(cands.map((c) => [c, 0]));
  let q = false, lines = 0;
  for (let i = 0; i < sample.length && lines < 8; i++) {
    const ch = sample[i];
    if (ch === '"') q = !q;
    else if (!q && ch === '\n') lines++;
    else if (!q && counts[ch] !== undefined) counts[ch]++;
  }
  return cands.reduce((a, b) => (counts[b] > counts[a] ? b : a), ',');
}

/** RFC-4180 style parser. Returns an array of rows (arrays of strings). */
export function parseDelimited(text, delim = ',') {
  const rows = [];
  let row = [], field = '', q = false;
  const n = text.length;
  for (let i = 0; i < n; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += ch;
    } else if (ch === '"' && field === '') {
      q = true;
    } else if (ch === delim) {
      row.push(field); field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}
