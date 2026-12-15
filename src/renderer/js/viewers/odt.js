import { UserError, el, domController, loadLib } from '../util.js';
import { odtToHtml } from '../lib/odf.js';

export async function render(file, viewer, ctx) {
  let html;
  const urls = [];
  try {
    await loadLib('jszip');
    const zip = await window.JSZip.loadAsync(file.data);
    html = await odtToHtml(zip, urls);
  } catch {
    throw new UserError('This does not look like a valid .odt file, or it is damaged.');
  }
  const host = el('div', 'doc-host');
  host.append(el('div', 'paper odf-body', html));
  viewer.append(host);
  ctx.notice('OpenDocument text is shown as a continuous page (approximate layout, no page breaks).');
  return domController(viewer, host, { reflow: true, destroy() { urls.forEach((u) => URL.revokeObjectURL(u)); } });
}
