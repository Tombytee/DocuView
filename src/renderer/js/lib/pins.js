// Pinned files: a short list of documents the person wants to keep at the top of Home and Recent.
// Stores the name, type and size next to the path, so a pinned file stays in the list even after it falls off the
// (limited) recent-files list.
const KEY = 'docuview.pins';

export function createPins(storage, max = 30) {
  const read = () => {
    try {
      const a = JSON.parse(storage.getItem(KEY) || '[]');
      return Array.isArray(a) ? a.filter((e) => e && typeof e.path === 'string' && typeof e.name === 'string') : [];
    } catch { return []; }
  };
  const write = (a) => { try { storage.setItem(KEY, JSON.stringify(a)); } catch { /* ignore */ } };
  return {
    list() { return read(); },
    has(path) { return read().some((e) => e.path === path); },
    // Pins the file, or unpins it when it is already pinned. Returns true when it is pinned afterwards.
    toggle({ path, name, ext, size }) {
      const a = read();
      const i = a.findIndex((e) => e.path === path);
      if (i >= 0) { a.splice(i, 1); write(a); return false; }
      if (a.length >= max) return null;              // list is full: tell the caller, do not drop an older pin silently
      a.unshift({ path, name, ext: ext || '', size: size || 0 });
      write(a);
      return true;
    },
    remove(path) { const a = read(); const n = a.filter((e) => e.path !== path); if (n.length !== a.length) write(n); },
    clear() { write([]); },
  };
}
