import { UserError, el, loadLib, availSize } from '../util.js';

const BASE = (p) => new URL(p, location.href).href;

const CSS_PER_PT = 96 / 72;
const android = () => !!(window.api && window.api.platform === 'android');

// A canvas keeps its pixels until the garbage collector gets to it. Setting its size to 0 hands the memory back at once.
function freeCanvas(c) { if (c) { c.width = 0; c.height = 0; } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const idle = () => new Promise((r) => (window.requestIdleCallback ? window.requestIdleCallback(() => r(), { timeout: 400 }) : setTimeout(r, 30)));

export async function render(file, viewer, ctx) {
  await loadLib('pdf');
  const pdfjs = window.pdfjsLib;
  pdfjs.GlobalWorkerOptions.workerSrc = BASE('vendor/pdf.worker.min.js');
  let cancelled = false;
  const open = async (params) => {
    const task = pdfjs.getDocument({
      ...params,
      cMapUrl: BASE('vendor/cmaps/'),
      cMapPacked: true,
      standardFontDataUrl: BASE('vendor/standard_fonts/'),
      isEvalSupported: false,
    });
    task.onPassword = async (update, reason) => {
      const pw = await ctx.askPassword(reason === 2 ? 'Incorrect password. Try again.' : null);
      if (pw == null) { cancelled = true; task.destroy(); } else update(pw);
    };
    return { task, pdf: await task.promise };
  };
  let pdf;
  try {
    try {
      // Big PDFs on Android arrive as a URL that is read piece by piece (never loaded whole into memory).
      pdf = (await open(file.url
        ? { url: file.url, rangeChunkSize: 1 << 18, disableAutoFetch: true, disableStream: false }
        : { data: file.data })).pdf;
    } catch (e) {
      if (!file.url || cancelled || (e && e.name === 'PasswordException')) throw e;
      console.warn('Streaming the PDF failed, reading the whole file instead', e);
      const full = await window.api.readFile(file.path, { full: true });
      pdf = (await open({ data: full.data })).pdf;
    }
  } catch (e) {
    if (cancelled) throw new UserError('Password entry was cancelled.', 'Protected document');
    if (e && e.name === 'InvalidPDFException') throw new UserError('This file is not a valid PDF or it is damaged.');
    if (e && e.name === 'PasswordException') throw new UserError('The password was not accepted.', 'Protected document');
    throw e;
  }

  const N = pdf.numPages;
  ctx.setPages(N);
  let first;
  try { first = await pdf.getPage(1); } catch (e) { try { pdf.destroy(); } catch { /* ignore */ } throw new UserError('This PDF could not be read. It may be damaged.'); }
  const firstDims = first.getViewport({ scale: 1, rotation: first.rotate });

  let zoom = 1;
  let rot = 0;
  const host = el('div', 'pdf-pages');
  viewer.append(host);

  const entries = [];
  for (let i = 0; i < N; i++) {
    const div = el('div', 'pdf-page');
    div.dataset.num = i + 1;
    entries.push({ num: i + 1, div, w: firstDims.width, h: firstDims.height, visible: false, rendered: false, gen: 0, textDivs: [], strs: [] });
    host.append(div);
  }

  const scale = () => zoom * CSS_PER_PT;
  const dispDims = (e) => (rot % 180 ? { w: e.h, h: e.w } : { w: e.w, h: e.h });
  function sizeEntry(e) {
    const d = dispDims(e);
    e.div.style.width = Math.floor(d.w * scale()) + 'px';
    e.div.style.height = Math.floor(d.h * scale()) + 'px';
  }
  entries.forEach(sizeEntry);

  // ---------- lazy rendering ----------
  const queue = [];
  let pumping = false;
  function release(e) {
    e.gen++;
    if (e.task) { try { e.task.cancel(); } catch { /* ignore */ } e.task = null; }
    e.div.querySelectorAll('canvas').forEach(freeCanvas);
    e.div.replaceChildren();
    e.rendered = false;
    e.rendering = false;
    e.textDivs = [];
    e.strs = [];
    if (e.page) { try { e.page.cleanup(); } catch { /* ignore */ } }
  }
  async function renderPage(e) {
    if (e.rendered || e.rendering) return;
    e.rendering = true;
    const gen = ++e.gen;
    try {
      const page = await pdf.getPage(e.num);
      if (gen !== e.gen) return;
      e.page = page;
      const intr = page.getViewport({ scale: 1, rotation: page.rotate });
      e.w = intr.width; e.h = intr.height;
      const vp = page.getViewport({ scale: scale(), rotation: (page.rotate + rot) % 360 });
      e.div.style.width = Math.floor(vp.width) + 'px';
      e.div.style.height = Math.floor(vp.height) + 'px';
      let out = Math.min(window.devicePixelRatio || 1, window.api.lowEnd ? 1.25 : 2);
      // A page zoomed far in can be tens of megapixels; phones (and old PCs) run out of memory long before that.
      // Above the cap the page is drawn at a lower resolution than the screen, which is blurry but never crashes.
      const maxPx = android() ? (window.api.lowEnd ? 3.5e6 : 7e6) : (window.api.lowEnd ? 8e6 : 16e6);
      if (vp.width * vp.height * out * out > maxPx) out = Math.sqrt(maxPx / (vp.width * vp.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width * out);
      canvas.height = Math.floor(vp.height * out);
      canvas.style.width = Math.floor(vp.width) + 'px';
      canvas.style.height = Math.floor(vp.height) + 'px';
      const rt = page.render({
        canvasContext: canvas.getContext('2d', { alpha: false }),
        viewport: vp,
        transform: out !== 1 ? [out, 0, 0, out, 0, 0] : null,
        background: '#ffffff',
      });
      e.task = rt;
      await rt.promise;
      if (gen !== e.gen) { freeCanvas(canvas); return; }
      const old = e.div.querySelector('canvas');
      e.div.replaceChildren(canvas);
      freeCanvas(old);                   // the stretched picture of the previous zoom level
      e.rendered = true;
      scheduleText(e, page, vp, gen);    // text (for selecting and searching) comes right after, never in the way of drawing
    } catch (err) {
      if (err && err.name === 'RenderingCancelledException') return;
      console.warn('Page render failed', e.num, err);
    } finally {
      if (gen === e.gen) e.rendering = false;
    }
  }
  // Text layers are built one at a time when the page is idle.
  const textQ = [];
  let textRunning = false;
  function scheduleText(e, page, vp, gen) {
    textQ.push({ e, page, vp, gen });
    if (!textRunning) runText();
  }
  async function runText() {
    textRunning = true;
    while (textQ.length) {
      const j = textQ.shift();
      if (j.gen !== j.e.gen) continue;
      await idle();
      if (j.gen !== j.e.gen || destroyed) continue;
      try {
        const tc = await j.page.getTextContent();
        if (j.gen !== j.e.gen) continue;
        const tdiv = el('div', 'textLayer');
        tdiv.style.setProperty('--scale-factor', j.vp.scale);
        j.e.div.append(tdiv);
        const textDivs = [];
        const strs = [];
        await pdfjs.renderTextLayer({ textContentSource: tc, container: tdiv, viewport: j.vp, textDivs, textContentItemsStr: strs }).promise;
        if (j.gen !== j.e.gen) { tdiv.remove(); continue; }
        j.e.textDivs = textDivs;
        j.e.strs = strs;
        applyHighlights(j.e, pendingScroll === j.e.num);
        if (pendingScroll === j.e.num) pendingScroll = 0;
      } catch (err) {
        if (!(err && err.name === 'RenderingCancelledException')) console.warn('Text layer failed', j.e.num, err);
      }
    }
    textRunning = false;
  }
  // While the page is flying past (a fast fling) nothing is drawn; pages are drawn when the scrolling slows down.
  let lastT = 0, lastY = 0, speed = 0, destroyed = false;
  const track = () => {
    const now = performance.now(), dt = now - lastT;
    if (dt > 0) speed = Math.abs(viewer.scrollTop - lastY) / dt;
    lastY = viewer.scrollTop; lastT = now;
  };
  viewer.addEventListener('scroll', track, { passive: true });
  async function pump() {
    if (pumping) return;
    pumping = true;
    while (queue.length) {
      for (let waited = 0; speed > 1.6 && performance.now() - lastT < 140 && waited < 700; waited += 60) await sleep(60);
      if (destroyed) break;
      const cur = state.page;
      queue.sort((a, b) => Math.abs(a.num - cur) - Math.abs(b.num - cur));
      const e = queue.shift();
      if (e.visible) await renderPage(e);
    }
    pumping = false;
  }
  const state = { page: 1 };
  const io = new IntersectionObserver(
    (list) => {
      for (const it of list) {
        const e = entries[+it.target.dataset.num - 1];
        e.visible = it.isIntersecting;
        if (it.isIntersecting) { if (!e.rendered && !queue.includes(e)) queue.push(e); }
        else if (e.rendered || e.rendering) release(e);
      }
      pump();
    },
    { root: viewer, rootMargin: window.api.lowEnd ? '600px 0px' : android() ? '900px 0px' : '1400px 0px' }
  );
  entries.forEach((e) => io.observe(e.div));

  // ---------- current page tracking ----------
  let raf = 0;
  function updateCurrent() {
    raf = 0;
    const probe = viewer.scrollTop + viewer.clientHeight / 3;
    let lo = 0, hi = N - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (entries[mid].div.offsetTop <= probe) lo = mid; else hi = mid - 1;
    }
    if (lo + 1 !== state.page) { state.page = lo + 1; ctx.setPage(state.page); }
  }
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(updateCurrent); };
  viewer.addEventListener('scroll', onScroll, { passive: true });

  // After a zoom change a page that is on screen keeps showing its old picture, stretched to the new size, until the
  // sharp one is ready. Before this the pages went blank and were redrawn one after another, which looked like lag.
  function keepStretched(e) {
    const canvas = e.div.querySelector('canvas');
    if (!canvas) { release(e); return; }
    e.gen++;
    if (e.task) { try { e.task.cancel(); } catch { /* ignore */ } e.task = null; }
    canvas.style.width = e.div.style.width;
    canvas.style.height = e.div.style.height;
    const tl = e.div.querySelector('.textLayer');
    if (tl) tl.remove();
    e.rendered = false;
    e.rendering = false;
    e.textDivs = [];
    e.strs = [];
  }

  function relayout(hard = false) {
    const cur = entries[state.page - 1];
    const frac = cur.div.offsetHeight ? (viewer.scrollTop - cur.div.offsetTop) / cur.div.offsetHeight : 0;
    const cx = viewer.scrollWidth ? (viewer.scrollLeft + viewer.clientWidth / 2) / viewer.scrollWidth : 0.5;
    for (const e of entries) {
      sizeEntry(e);
      if (e.rendered || e.rendering) {
        if (e.rendered && e.visible && !hard) keepStretched(e); else release(e);
        if (e.visible && !queue.includes(e)) queue.push(e);
      }
    }
    viewer.scrollTop = cur.div.offsetTop + frac * cur.div.offsetHeight;
    viewer.scrollLeft = Math.max(0, cx * viewer.scrollWidth - viewer.clientWidth / 2);
    pump();
  }

  // Android wants memory back: drop every picture that is not on screen, and the caches.
  function onTrim() {
    for (const e of entries) if (!e.visible && (e.rendered || e.rendering)) release(e);
    strCache.clear();
    try { Promise.resolve(pdf.cleanup()).catch(() => {}); } catch { /* ignore */ }
  }
  window.addEventListener('dv-trim', onTrim);

  // ---------- search ----------
  let query = '';
  let matches = [];
  let cur = -1;
  const strCache = new Map();
  async function pageStrings(num) {
    if (strCache.has(num)) return strCache.get(num);
    const page = await pdf.getPage(num);
    const tc = await page.getTextContent();
    const s = tc.items.filter((it) => it.str !== undefined).map((it) => it.str.toLowerCase());
    strCache.set(num, s);
    return s;
  }
  let pendingScroll = 0;   // page that should be centred on the current match once its text is ready
  function applyHighlights(e, scroll) {
    if (!query || !e.rendered) return;
    const q = query.toLowerCase();
    let k = 0;
    e.strs.forEach((s, idx) => {
      const d = e.textDivs[idx];
      if (!d) return;
      const hit = s.toLowerCase().includes(q);
      d.classList.toggle('hit', hit);
      const isCur = hit && matches[cur] && matches[cur].page === e.num && matches[cur].k === k;
      d.classList.toggle('cur', !!isCur);
      if (isCur && scroll) d.scrollIntoView({ block: 'center', inline: 'nearest' });
      if (hit) k++;
    });
  }
  function clearHighlights() {
    for (const e of entries) for (const d of e.textDivs) d.classList.remove('hit', 'cur');
  }
  async function search(q, dir = 1) {
    if (!q) { query = ''; matches = []; cur = -1; clearHighlights(); return { index: 0, total: 0 }; }
    if (q !== query) {
      query = q; matches = []; cur = -1;
      const ql = q.toLowerCase();
      for (let p = 1; p <= N; p++) {
        const s = await pageStrings(p);
        let k = 0;
        s.forEach((t) => { if (t.includes(ql)) matches.push({ page: p, k: k++ }); });
        if (q !== query) return null;
      }
      if (!matches.length) { clearHighlights(); return { index: 0, total: 0 }; }
      cur = Math.max(0, matches.findIndex((m) => m.page >= state.page));
    } else if (matches.length) {
      cur = (cur + dir + matches.length) % matches.length;
    }
    if (!matches.length) return { index: 0, total: 0 };
    const m = matches[cur];
    const e = entries[m.page - 1];
    pendingScroll = m.page;
    if (e.rendered && e.textDivs.length) { applyHighlights(e, true); pendingScroll = 0; }
    else viewer.scrollTop = e.div.offsetTop - 12;
    // re-run highlights on pages that are already drawn so old "current" marks are cleared
    entries.forEach((x) => { if (x.rendered && x !== e) applyHighlights(x); });
    return { index: cur + 1, total: matches.length };
  }

  return {
    zoomable: true,
    keepsScroll: true,
    minZoom: 0.25,
    maxZoom: 5,
    applyZoom(z) { zoom = z; relayout(); },
    fit(mode) {
      const d = dispDims(entries[state.page - 1]);
      const byW = availSize(viewer).w / (d.w * CSS_PER_PT);
      if (mode === 'page') return Math.min(byW, availSize(viewer).h / (d.h * CSS_PER_PT));
      return byW;
    },
    goto(n) {
      const e = entries[Math.min(N, Math.max(1, n)) - 1];
      viewer.scrollTop = e.div.offsetTop - 12;
    },
    rotate(deg) { rot = (rot + deg + 360) % 360; relayout(true); },
    search,
    clearSearch() { query = ''; matches = []; cur = -1; clearHighlights(); },
    destroy() {
      destroyed = true;
      io.disconnect();
      window.removeEventListener('dv-trim', onTrim);
      viewer.removeEventListener('scroll', onScroll);
      viewer.removeEventListener('scroll', track);
      entries.forEach((e) => e.div.querySelectorAll('canvas').forEach(freeCanvas));
      entries.forEach((e) => { if (e.task) { try { e.task.cancel(); } catch { /* ignore */ } } });
      try { pdf.destroy(); } catch { /* ignore */ }
    },
  };
}
