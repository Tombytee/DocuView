import { UserError, el, decodeText, domController, loadLib } from '../util.js';

export async function render(file, viewer, ctx) {
  await loadLib('markdown');
  const { marked, DOMPurify } = window;
  const raw = decodeText(file.data);
  let html;
  try {
    html = DOMPurify.sanitize(marked.parse(raw, { gfm: true }), { USE_PROFILES: { html: true } });
  } catch {
    throw new UserError('This Markdown file could not be parsed.');
  }
  const host = el('div', 'doc-host');
  const paper = el('div', 'paper md-body', html);
  host.append(paper);
  viewer.append(host);
  paper.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute('href') || '';
    if (/^(https?:|mailto:)/i.test(href)) window.api.openExternal(href);
  });
  if (paper.querySelector('img')) ctx.notice('Images that point to files or websites are not loaded, to keep documents private.');
  return domController(viewer, host, { reflow: true });
}
