import { UserError, el, toAB, trackPages, domController, loadLib } from '../util.js';
import { parsePptx, parseOdp, renderSlides } from '../lib/slides.js';

async function simplified(file, viewer, ctx, host, urls) {
  const zip = await window.JSZip.loadAsync(file.data);
  const slides = ['odp', 'otp'].includes(file.ext) ? await parseOdp(zip, urls) : await parsePptx(zip, urls);
  if (!slides.length) throw new UserError('This presentation has no slides.');
  host.className = 'pptx-host';
  host.replaceChildren();
  return renderSlides(host, slides);
}

export async function render(file, viewer, ctx) {
  await loadLib('pptx').catch(() => loadLib('jszip'));
  const host = el('div', 'pptx-host');
  viewer.append(host);
  const urls = [];
  let cards = null;

  try {
    if (['pptx', 'pptm', 'ppsx', 'potx'].includes(file.ext) && window.pptxPreview && window.pptxPreview.init) {
      try {
        const previewer = window.pptxPreview.init(host, { width: 960, height: 540, mode: 'list' });
        await previewer.preview(toAB(file.data));
        const found = Array.from(host.querySelectorAll('.pptx-preview-slide-wrapper'));
        if (found.length && host.scrollHeight > 100) cards = found;
        else throw new Error('no slides');
      } catch (e) {
        console.warn('pptx-preview failed, using simplified renderer', e);
        host.replaceChildren();
        cards = null;
      }
    }
    if (!cards) {
      cards = await simplified(file, viewer, ctx, host, urls);
      ctx.notice('Showing a simplified view of this presentation (text, tables and pictures; no exact slide layout).');
    }
  } catch (e) {
    if (e && e.userFacing) throw e;
    throw new UserError('This presentation could not be read. It may be encrypted, damaged or not a real .' + file.ext + ' file.');
  }

  ctx.setPages(cards.length);
  const stop = trackPages(viewer, cards, (n) => ctx.setPage(n));
  return domController(viewer, host, {
    goto(n) { viewer.scrollTop = cards[n - 1].getBoundingClientRect().top - viewer.getBoundingClientRect().top + viewer.scrollTop - 12; },
    fit(mode) {
      const prev = host.style.zoom;
      host.style.zoom = 1;
      const w = cards[0].offsetWidth || 960;
      const h = cards[0].offsetHeight || 540;
      host.style.zoom = prev;
      const byW = (viewer.clientWidth - 48) / w;
      return mode === 'page' ? Math.min(byW, (viewer.clientHeight - 32) / h) : byW;
    },
    destroy() { stop(); urls.forEach((u) => URL.revokeObjectURL(u)); },
  });
}
