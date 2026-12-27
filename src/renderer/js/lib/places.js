// "Continue where you left off": remembers, per file, the page or scroll position and the zoom.
// Pure logic on top of a Storage-like object (getItem / setItem), so it can be tested without a browser.
const KEY = 'docuview.places';
const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function createPlaces(storage, max = 150) {
  const read = () => {
    try {
      const o = JSON.parse(storage.getItem(KEY) || '{}');
      return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    } catch { return {}; }
  };
  const write = (o) => { try { storage.setItem(KEY, JSON.stringify(o)); } catch { /* storage full or blocked: forget quietly */ } };
  return {
    // Returns the saved place for this file, or null. A file whose size changed is a different file: no place.
    get(path, size) {
      const e = read()[path];
      if (!e || typeof e !== 'object') return null;
      if (size != null && e.s != null && e.s !== size) return null;
      const m = ['width', 'page', 'fixed'].includes(e.m) ? e.m : 'width';
      return { page: Math.round(num(e.pg, 1, 1e6, 1)), ratio: num(e.r, 0, 1, 0), zoom: num(e.z, 0.1, 8, 1), mode: m };
    },
    set(path, { page, ratio, zoom, mode, size }, now = Date.now()) {
      if (!path) return;
      const all = read();
      all[path] = { pg: page, r: Math.round(ratio * 10000) / 10000, z: Math.round(zoom * 1000) / 1000, m: mode, s: size, t: now };
      const keys = Object.keys(all);
      if (keys.length > max) {            // forget the oldest ones
        keys.sort((a, b) => (all[a].t || 0) - (all[b].t || 0));
        for (const k of keys.slice(0, keys.length - max)) delete all[k];
      }
      write(all);
    },
    remove(path) { const all = read(); if (path in all) { delete all[path]; write(all); } },
    clear() { write({}); },
    count() { return Object.keys(read()).length; },
  };
}
