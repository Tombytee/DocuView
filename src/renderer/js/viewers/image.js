import { UserError, el, MIME } from '../util.js';

export async function render(file, viewer) {
  const url = URL.createObjectURL(new Blob([file.data], { type: MIME[file.ext] || 'image/png' }));
  const img = new Image();
  try {
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
  } catch {
    URL.revokeObjectURL(url);
    throw new UserError('This image could not be decoded.');
  }
  const nw = img.naturalWidth || 800;
  const nh = img.naturalHeight || 600;
  const host = el('div', 'img-host');
  const box = el('div');
  box.style.cssText = 'position:relative;margin:0 auto';
  img.style.cssText = 'position:absolute;left:50%;top:50%;max-width:none;background:#fff';
  box.append(img);
  host.append(box);
  viewer.append(host);
  let z = 1, rot = 0;
  const layout = () => {
    const sw = rot % 180 ? nh : nw, sh = rot % 180 ? nw : nh;
    box.style.width = sw * z + 'px';
    box.style.height = sh * z + 'px';
    img.style.width = nw * z + 'px';
    img.style.height = nh * z + 'px';
    img.style.transform = `translate(-50%,-50%) rotate(${rot}deg)`;
  };
  layout();
  return {
    zoomable: true,
    minZoom: 0.05,
    maxZoom: 8,
    applyZoom(s) { z = s; layout(); },
    fit(mode) {
      const sw = rot % 180 ? nh : nw, sh = rot % 180 ? nw : nh;
      const byW = (viewer.clientWidth - 48) / sw;
      return mode === 'page' ? Math.min(byW, (viewer.clientHeight - 32) / sh) : byW;
    },
    rotate(d) { rot = (rot + d + 360) % 360; layout(); },
    destroy() { URL.revokeObjectURL(url); },
  };
}
