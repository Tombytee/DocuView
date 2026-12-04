import { el, esc, decodeText, domController } from '../util.js';

const BIG = 1500000;
const LINES = 4000;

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

export async function render(file, viewer, ctx) {
  const text = decodeText(file.data);
  const wrap = !['xml', 'json', 'log', 'yml', 'yaml', 'ini'].includes(file.ext);
  const host = el('div', 'doc-host');
  const paper = el('div', 'paper text-paper');
  host.append(paper);
  viewer.append(host);
  let io = null;

  if (text.length <= BIG) {
    const pre = el('pre', wrap ? 'wrap' : '');
    if (file.ext === 'xml') pre.innerHTML = highlightXml(text);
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
  return domController(viewer, host, { destroy() { if (io) io.disconnect(); } });
}
