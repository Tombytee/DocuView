import { el, decodeText, domController } from '../util.js';

const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:"><style>::selection{background:rgba(11,87,208,.28);color:inherit}</style>`;

function inject(src) {
  if (/<head[^>]*>/i.test(src)) return src.replace(/<head[^>]*>/i, (m) => m + CSP);
  if (/<html[^>]*>/i.test(src)) return src.replace(/<html[^>]*>/i, (m) => m + `<head>${CSP}</head>`);
  return `<!doctype html><html><head>${CSP}<meta charset="utf-8"></head><body>${src}</body></html>`;
}

export async function render(file, viewer, ctx) {
  const src = decodeText(file.data);
  const host = el('div', 'doc-host');
  const frame = el('iframe', 'html-frame');
  frame.setAttribute('sandbox', 'allow-same-origin'); // scripts stay disabled
  frame.style.width = '960px';
  frame.style.height = '600px';
  host.append(frame);
  viewer.append(host);

  let ro = null;
  await new Promise((resolve) => {
    frame.addEventListener('load', () => {
      const d = frame.contentDocument;
      if (d) {
        const fit = () => { frame.style.height = Math.max(400, d.documentElement.scrollHeight) + 'px'; };
        fit();
        ro = new ResizeObserver(fit);
        ro.observe(d.documentElement);
        d.addEventListener('click', (e) => {
          const a = e.target.closest && e.target.closest('a');
          if (!a) return;
          e.preventDefault();
          const href = a.getAttribute('href') || '';
          if (/^(https?:|mailto:)/i.test(href)) window.api.openExternal(href);
          else if (href.startsWith('#')) {
            const t = d.getElementById(href.slice(1));
            if (t) t.scrollIntoView();
          }
        });
      }
      resolve();
    }, { once: true });
    frame.srcdoc = inject(src);
  });
  ctx.notice('Scripts, external images and relative resources in HTML files are blocked for your safety.');
  return domController(viewer, host, { destroy() { if (ro) ro.disconnect(); } });
}
