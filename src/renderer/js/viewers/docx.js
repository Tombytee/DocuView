import { UserError, el, toAB, trackPages, domController } from '../util.js';

export async function render(file, viewer, ctx) {
  if (!window.docx) throw new Error('DOCX engine is missing (run "npm run vendor").');
  const host = el('div', 'doc-host');
  const styles = el('div');
  viewer.append(styles, host);
  try {
    await window.docx.renderAsync(toAB(file.data), host, styles, {
      className: 'docx',
      inWrapper: true,
      breakPages: true,
      ignoreLastRenderedPageBreak: false,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
      experimental: true,
    });
  } catch (e) {
    throw new UserError('This does not look like a valid .docx file, or it is encrypted or damaged.', "Can't read this Word document");
  }
  const pages = Array.from(host.querySelectorAll('section.docx'));
  if (!pages.length) throw new UserError('The document contains nothing that can be displayed.');
  ctx.setPages(pages.length);
  const stop = trackPages(viewer, pages, (n) => ctx.setPage(n));
  return domController(viewer, host, {
    goto(n) { viewer.scrollTop = (pages[n - 1].getBoundingClientRect().top - viewer.getBoundingClientRect().top + viewer.scrollTop) - 12; },
    fit(mode) {
      const prev = host.style.zoom;
      host.style.zoom = 1;
      const w = pages[0].offsetWidth || 1;
      const h = pages[0].offsetHeight || 1;
      host.style.zoom = prev;
      const byW = (viewer.clientWidth - 48) / w;
      return mode === 'page' ? Math.min(byW, (viewer.clientHeight - 32) / h) : byW;
    },
    destroy() { stop(); },
  });
}
