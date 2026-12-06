import { UserError, el, toAB, loadLib } from '../util.js';

export async function render(file, viewer, ctx) {
  await loadLib('epub');
  let book;
  try {
    book = window.ePub(toAB(file.data));
    await book.ready;
  } catch {
    throw new UserError('This does not look like a valid EPUB e-book, or it is damaged or protected by DRM.');
  }
  viewer.classList.add('flush');
  const host = el('div', 'epub-host');
  viewer.append(host);
  const rendition = book.renderTo(host, { width: '100%', height: '100%', flow: 'scrolled', manager: 'continuous', spread: 'none' });
  try { rendition.themes.default({ '::selection': { background: 'rgba(11, 87, 208, .28)' } }); } catch { /* cosmetic only */ }
  await rendition.display();

  const total = book.spine.length;
  ctx.setPages(total);
  rendition.on('relocated', (loc) => { if (loc && loc.start) ctx.setPage(loc.start.index + 1); });

  let query = '';
  let results = [];
  let cur = -1;

  return {
    zoomable: true,
    minZoom: 0.5,
    maxZoom: 3,
    applyZoom(z) { rendition.themes.fontSize(Math.round(z * 100) + '%'); },
    fit() { return 1; },
    goto(n) {
      const item = book.spine.get(Math.min(total, Math.max(1, n)) - 1);
      if (item) rendition.display(item.href);
    },
    async search(q, dir = 1) {
      if (!q) return { index: 0, total: 0 };
      if (q !== query) {
        query = q; results = []; cur = -1;
        for (const item of book.spine.spineItems) {
          try {
            await item.load(book.load.bind(book));
            results.push(...item.find(q));
            item.unload();
          } catch { /* skip unreadable chapter */ }
          if (q !== query) return null;
        }
        cur = results.length ? 0 : -1;
      } else if (results.length) {
        cur = (cur + dir + results.length) % results.length;
      }
      if (!results.length) return { index: 0, total: 0 };
      await rendition.display(results[cur].cfi);
      return { index: cur + 1, total: results.length };
    },
    clearSearch() { query = ''; results = []; cur = -1; },
    destroy() { try { rendition.destroy(); book.destroy(); } catch { /* ignore */ } },
  };
}
