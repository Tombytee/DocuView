import { UserError, el, decodeText, domController } from '../util.js';
import { rtfToHtml } from '../lib/rtf-convert.js';

export async function render(file, viewer, ctx) {
  const src = decodeText(file.data);
  if (!/^\s*\{\\rtf/.test(src)) throw new UserError('This file is not valid RTF.');
  const { html, hasPict } = rtfToHtml(src);
  const host = el('div', 'doc-host');
  host.append(el('div', 'paper rtf-body', html || '<p><br></p>'));
  viewer.append(host);
  if (hasPict) ctx.notice('Pictures embedded in RTF files are not displayed.');
  return domController(viewer, host, { reflow: true });
}
