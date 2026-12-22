import { el, esc, decodeText, domController } from '../util.js';
import { highlight, LANG_OF } from '../lib/highlight.js';

// Phones lay out and colour text far more slowly than a PC, so long text is split into chunks sooner there.
const PHONE = !!(window.api && window.api.platform === 'android');
const BIG = PHONE ? 250000 : 1500000;
const LINES = PHONE ? 1500 : 4000;
const COLOUR_MAX = PHONE ? 120000 : 400000; // above this size plain text keeps scrolling smooth
const PRETTY_MAX = PHONE ? 400000 : 1500000;

function highlightXml(text) {
  return esc(text).replace(
    /(&lt;!--[\s\S]*?--&gt;)|(&lt;\/?)([\w:.-]+)([\s\S]*?)(\/?&gt;)/g,
    (m, com, open, name, attrs, close) => {
      if (com) return `<span class="xml-com">${com}</span>`;
      const a = attrs.replace(/([\w:.-]+)=(&quot;[\s\S]*?&quot;|'[^']*')/g, '<span class="xml-attr">$1</span>=<span class="xml-val">$2</span>');
      return `<span class="xml-tag">${open}${name}</span>${a}<span class="xml-tag">${close}</span>`;
    }
  );
}

function prettyXml(src) {
  if (/\n\s*</.test(src.trim())) return src; // already multi-line
  let depth = 0;
  return src.replace(/>\s*</g, '>\n<').split('\n').map((line) => {
    const l = line.trim();
    if (/^<\//.test(l)) depth = Math.max(0, depth - 1);
    const out = '  '.repeat(depth) + l;
    if (/^<[^!?\/][^>]*[^\/]>$/.test(l) && !/<\/[^>]+>$/.test(l)) depth++;
    return out;
  }).join('\n');
}

const WIDE_LINE = 180;   // characters; about 1400 px in the code font
function longestLine(t) {
  let best = 0, at = 0;
  while (at <= t.length) {
    let e = t.indexOf('\n', at);
    if (e < 0) e = t.length;
    if (e - at > best) best = e - at;
    if (best > WIDE_LINE) return best;
    at = e + 1;
  }
  return best;
}

export async function render(file, viewer, ctx) {
  let text = decodeText(file.data);
  if (file.ext === 'xml' && text.length < PRETTY_MAX) text = prettyXml(text);
  // JSON.parse would round numbers above 2^53 and reorder numeric keys, so such files are shown exactly as they are.
  if (file.ext === 'json' && text.length < PRETTY_MAX && !/\n/.test(text.trim().slice(0, 2000)) && !/\d{16,}|"\d+"\s*:/.test(text)) {
    try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* not valid JSON: show as it is */ }
  }
  const lang = LANG_OF[file.ext];
  // Code, XML and logs keep their line breaks and are not wrapped, so the paper grows to the longest line.
  // A line that is too long for that (minified code, one-line logs) is wrapped instead: text must never leave the paper.
  const wrap = (!['xml', 'log'].includes(file.ext) && !lang) || longestLine(text) > WIDE_LINE;
  const host = el('div', 'doc-host');
  const paper = el('div', wrap ? 'paper text-paper' : 'paper text-paper grow');
  host.append(paper);
  viewer.append(host);
  let io = null;

  if (text.length <= BIG) {
    const pre = el('pre', wrap ? 'wrap' : '');
    if (file.ext === 'xml') pre.innerHTML = highlightXml(text);
    else if (lang && text.length <= COLOUR_MAX) pre.innerHTML = highlight(text, lang);
    else pre.textContent = text;
    paper.append(pre);
  } else {
    const lines = text.split('\n');
    let at = 0;
    const sentinel = el('div', 'sentinel');
    const addChunk = () => {
      if (at >= lines.length) return;
      const pre = el('pre', wrap ? 'wrap' : '');
      pre.textContent = lines.slice(at, at + LINES).join('\n') + '\n';
      at += LINES;
      paper.insertBefore(pre, sentinel);
      if (at >= lines.length && io) io.disconnect();
    };
    paper.append(sentinel);
    addChunk();
    io = new IntersectionObserver((e) => { if (e[0].isIntersecting) addChunk(); }, { root: viewer, rootMargin: '2500px' });
    io.observe(sentinel);
    ctx.notice('Large file: it loads progressively as you scroll, so Find only covers the parts already loaded.');
  }
  return domController(viewer, host, { reflow: true, destroy() { if (io) io.disconnect(); } });
}
