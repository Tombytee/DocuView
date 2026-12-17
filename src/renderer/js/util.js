export class UserError extends Error {
  constructor(message, title = "Can't open this file") {
    super(message);
    this.title = title;
    this.userFacing = true;
  }
}

const LIBS = {
  pdf: ['vendor/pdf.min.js'],
  jszip: ['vendor/jszip.min.js'],
  docx: ['vendor/jszip.min.js', 'vendor/docx-preview.min.js'],
  xlsx: ['vendor/xlsx.full.min.js'],
  markdown: ['vendor/marked.umd.js', 'vendor/purify.min.js'],
  epub: ['vendor/jszip.min.js', 'vendor/epub.min.js'],
  pptx: ['vendor/jszip.min.js', 'vendor/pptx-preview.js'],
};
const loaded = new Map();
function loadScript(src) {
  if (!loaded.has(src)) {
    loaded.set(src, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => { loaded.delete(src); reject(new Error('Could not load ' + src + ' (run "npm run vendor")')); };
      document.head.append(s);
    }));
  }
  return loaded.get(src);
}
/** Loads a rendering engine only when a document needs it (keeps startup fast and RAM low). */
export async function loadLib(name) {
  if (name === 'pdf' && !document.querySelector('link[data-pdf]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = 'vendor/pdf_viewer.css'; l.dataset.pdf = '1';
    document.head.append(l);
  }
  for (const f of LIBS[name]) await loadScript(f); // sequential: later files depend on earlier ones
}

export const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function el(tag, cls = '', html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
}

export function toAB(bytes) {
  // No copy when the bytes already are a whole buffer: a copy of a big document doubles the memory it needs.
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) return bytes.buffer;
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/** Decode bytes as text: honours BOMs, tries UTF-8, falls back to Windows-1252. */
export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder('utf-8').decode(bytes.subarray(3));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Reports which element (page) is most visible. Returns a disconnect function. */
export function trackPages(root, els, cb) {
  const ratios = new Map();
  let cur = 0;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) ratios.set(+e.target.dataset.idx, e.isIntersecting ? e.intersectionRatio : 0);
      let best = -1, br = 0;
      for (const [i, r] of ratios) if (r > br || (r === br && r > 0 && i < best)) { br = r; best = i; }
      if (best >= 0 && best + 1 !== cur) { cur = best + 1; cb(cur); }
    },
    { root, threshold: [0, 0.25, 0.5, 0.75, 1] }
  );
  els.forEach((e, i) => { e.dataset.idx = i; io.observe(e); });
  return () => io.disconnect();
}

/** Standard controller for documents rendered into a DOM host (zoomed with CSS zoom). */
// Space really available for content inside a scroll container (its client box minus its own padding).
// Fit-to-width / fit-to-page used fixed constants before, which was a few px off and caused a stray scrollbar.
export function availSize(el) {
  const cs = getComputedStyle(el);
  const f = (v) => parseFloat(v) || 0;
  return {
    w: Math.max(100, el.clientWidth - f(cs.paddingLeft) - f(cs.paddingRight) - 1),
    h: Math.max(100, el.clientHeight - f(cs.paddingTop) - f(cs.paddingBottom)),
  };
}

export function domController(viewer, host, extra = {}) {
  // Text-like documents (plain text, Markdown, RTF, ODT, old .doc) have no fixed page size. On a phone they reflow to the
  // screen width at a readable size instead of being shrunk like a printed page.
  if (extra.reflow && window.api && window.api.platform === 'android') host.classList.add('reflow');
  return {
    zoomable: true,
    minZoom: 0.25,
    maxZoom: 5,
    maxAutoZoom: 1,
    applyZoom(s) { host.style.zoom = s; },
    fit() {
      const prev = host.style.zoom;
      host.style.zoom = 1;
      const w = host.scrollWidth || host.offsetWidth || 1;
      host.style.zoom = prev;
      return availSize(viewer).w / w;
    },
    destroy() {},
    ...extra,
  };
}

export const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml',
  avif: 'image/avif', ico: 'image/x-icon', jfif: 'image/jpeg',
};
