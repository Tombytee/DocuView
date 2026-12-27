// Small, forgiving search for the command palette. Every typed word must appear in the text, in any order;
// letters of one word may be spread out ("zin" finds "Zoom in"). Better matches get a higher score.
export function score(query, text) {
  const q = String(query || '').toLowerCase().trim();
  const t = String(text || '').toLowerCase();
  if (!q) return 0;
  let total = 0;
  for (const word of q.split(/\s+/)) {
    const at = t.indexOf(word);
    if (at >= 0) {                                    // the word is in the text as it is
      total += 100 - Math.min(at, 60) + (at === 0 || /[\s\-_/.\\]/.test(t[at - 1]) ? 40 : 0) + word.length * 2;
      continue;
    }
    let i = 0, last = -2, run = 0, s = 0;             // otherwise: its letters, in order
    for (const ch of word) {
      const j = t.indexOf(ch, i);
      if (j < 0) return -1;
      s += j === last + 1 ? (++run, 6 + run) : (run = 0, 2) - Math.min(j - i, 8) * 0.1;
      if (j === 0 || /[\s\-_/.\\]/.test(t[j - 1])) s += 4;
      last = j; i = j + 1;
    }
    total += s;
  }
  return total;
}

// items: any objects; text(item) is what is searched. Returns the matching items, best first (stable for ties).
export function rank(items, query, text) {
  if (!String(query || '').trim()) return items.slice();
  return items
    .map((it, i) => ({ it, i, s: score(query, text(it)) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.it);
}
