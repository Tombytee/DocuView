// Pinch-to-zoom and double-tap zoom for the phone app (loaded only on Android).
//
// Why this exists: re-laying out a document on every finger movement is what made the old pinch stutter (a PDF has to
// redraw its pages each time). Here the document is only *scaled on the GPU* (a CSS transform, one write per frame)
// while the fingers move, and the real zoom is applied exactly once, when the fingers lift. Panning with two fingers
// works too, and the spot between your fingers stays under them after the zoom is applied.

const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 28;

export function initTouchZoom({ viewer, state, setZoom, fit, haptic }) {
  let g = null;            // the pinch in progress
  let raf = 0;
  let lastTap = null;      // { t, x, y } of the previous single tap
  let anim = null;         // double-tap animation in progress

  const gap = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = (t) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
  const zoomable = () => !!(state.view === 'doc' && state.ctrl && state.ctrl.zoomable);

  // The element that holds the pages. Styles/empty helpers are skipped; the tallest child is the document.
  function target() {
    let best = null;
    for (const c of viewer.children) {
      if (!c.offsetHeight || c.tagName === 'STYLE') continue;
      if (!best || c.offsetHeight > best.offsetHeight) best = c;
    }
    return best;
  }

  function begin(el, cx, cy) {
    const r = el.getBoundingClientRect();
    const v = viewer.getBoundingClientRect();
    // remember which spot of the document is under the fingers, as a fraction of the page (or of the whole document)
    const hit = document.elementFromPoint(cx, cy);
    let anchor = hit && hit.closest ? (hit.closest('.pdf-page') || null) : null;
    if (!anchor || !el.contains(anchor)) anchor = el;
    const ar = anchor.getBoundingClientRect();
    g = {
      anchor, fx: ar.width ? (cx - ar.left) / ar.width : 0.5, fy: ar.height ? (cy - ar.top) / ar.height : 0.5,
      el, c0: { x: cx, y: cy }, c: { x: cx, y: cy }, f: 1,
      z0: state.zoom, d0: 1,
      lo: (state.ctrl.minZoom || 0.25) / state.zoom,
      hi: (state.ctrl.maxZoom || 5) / state.zoom,
      L: viewer.scrollLeft, T: viewer.scrollTop,
      sw: viewer.scrollWidth, sh: viewer.scrollHeight,
      vx: v.left, vy: v.top, hit: false,
    };
    el.style.transformOrigin = `${cx - r.left}px ${cy - r.top}px`;
    el.style.willChange = 'transform';
    viewer.classList.add('pinching');
  }

  function paint() {
    raf = 0;
    if (!g) return;
    const dx = g.c.x - g.c0.x, dy = g.c.y - g.c0.y;
    g.el.style.transform = `translate3d(${dx}px,${dy}px,0) scale(${g.f})`;
  }

  // Apply the real zoom once, then put the document back under the fingers.
  function finish() {
    if (!g) return;
    const s = g;
    g = null;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    s.el.style.transition = '';
    s.el.style.transform = '';
    s.el.style.transformOrigin = '';
    s.el.style.willChange = '';
    viewer.classList.remove('pinching');
    if (Math.abs(s.f - 1) < 0.01) return;
    setZoom(s.z0 * s.f, 'fixed');
    // the spot that was under the fingers (a fraction of its page) must now be under the fingers' last position
    const a = s.anchor && s.anchor.isConnected ? s.anchor : s.el;
    const r = a.getBoundingClientRect();
    if (r.width && r.height) {
      viewer.scrollLeft += r.left + s.fx * r.width - s.c.x;
      viewer.scrollTop += r.top + s.fy * r.height - s.c.y;
    } else {
      const rw = s.sw > viewer.clientWidth + 1 ? viewer.scrollWidth / s.sw : 1;
      const rh = viewer.scrollHeight / (s.sh || 1);
      viewer.scrollLeft = Math.max(0, (s.L + s.c0.x - s.vx) * rw - (s.c.x - s.vx));
      viewer.scrollTop = Math.max(0, (s.T + s.c0.y - s.vy) * rh - (s.c.y - s.vy));
    }
  }

  viewer.addEventListener('touchstart', (e) => {
    if (anim) { anim(); }
    if (e.touches.length === 2 && zoomable()) {
      if (g) finish();
      const el = target();
      if (!el) return;
      const m = mid(e.touches);
      begin(el, m.x, m.y);
      g.d0 = gap(e.touches) || 1;
      lastTap = null;
    } else if (e.touches.length > 2) {
      lastTap = null;
    }
  }, { passive: true });

  viewer.addEventListener('touchmove', (e) => {
    if (!g || e.touches.length !== 2) return;
    e.preventDefault();
    g.f = Math.min(g.hi, Math.max(g.lo, gap(e.touches) / g.d0));
    g.c = mid(e.touches);
    // a small buzz when the limit is reached, once per pinch
    if (!g.hit && (g.f === g.hi || g.f === g.lo)) { g.hit = true; if (haptic) haptic('limit'); }
    if (!raf) raf = requestAnimationFrame(paint);
  }, { passive: false });

  const end = (e) => {
    if (g && e.touches.length < 2) { finish(); return; }
    // double tap: two quick single taps close together
    if (e.type === 'touchend' && e.touches.length === 0 && e.changedTouches.length === 1 && zoomable()) {
      const t = e.changedTouches[0];
      const now = performance.now();
      if (lastTap && now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < DOUBLE_TAP_PX) {
        lastTap = null;
        doubleTap(t.clientX, t.clientY);
      } else lastTap = { t: now, x: t.clientX, y: t.clientY, moved: false };
    }
  };
  viewer.addEventListener('touchend', end, { passive: true });
  viewer.addEventListener('touchcancel', (e) => { lastTap = null; if (g) finish(); }, { passive: true });
  // a scroll or drag is not a tap
  viewer.addEventListener('touchmove', (e) => { if (lastTap && e.touches.length === 1) { const t = e.touches[0]; if (Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) > 12) lastTap = null; } }, { passive: true });

  // Double tap: zoom in to 2.2x around the finger, or back to fit-to-width when already zoomed in.
  function doubleTap(cx, cy) {
    const el = target();
    if (!el || g) return;
    const fitZ = state.ctrl.fit ? state.ctrl.fit('width') : 1;
    const zoomedIn = state.zoom > fitZ * 1.25;
    const want = zoomedIn ? fitZ : Math.min(state.ctrl.maxZoom || 5, Math.max(state.zoom * 2.2, fitZ * 2));
    const goal = Math.min(state.ctrl.maxZoom || 5, Math.max(state.ctrl.minZoom || 0.25, want));
    if (Math.abs(goal - state.zoom) < 0.02) return;
    begin(el, cx, cy);
    g.f = goal / g.z0;
    if (haptic) haptic('tick');
    const reduce = document.body.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { paint(); finish(); return; }
    // animate the scale on the GPU, then apply the real zoom
    g.el.style.transition = 'transform .22s cubic-bezier(.2,0,0,1)';
    let done = false;
    const stop = () => { if (done) return; done = true; anim = null; clearTimeout(timer); g && g.el.removeEventListener('transitionend', stop); finish(); };
    anim = stop;
    const timer = setTimeout(stop, 320);
    g.el.addEventListener('transitionend', stop, { once: true });
    requestAnimationFrame(() => { if (g) paint(); });
  }
}
