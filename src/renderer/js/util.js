export class UserError extends Error {
  constructor(message, title = "Can't open this file") {
    super(message);
    this.title = title;
    this.userFacing = true;
  }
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
export function domController(viewer, host, extra = {}) {
  return {
    zoomable: true,
    minZoom: 0.25,
    maxZoom: 5,
    applyZoom(s) { host.style.zoom = s; },
    fit() {
      const prev = host.style.zoom;
      host.style.zoom = 1;
      const w = host.scrollWidth || host.offsetWidth || 1;
      host.style.zoom = prev;
      return (viewer.clientWidth - 48) / w;
    },
    destroy() {},
    ...extra,
  };
}

export const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml',
};
