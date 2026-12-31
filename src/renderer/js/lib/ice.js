// Ice on buttons. In winter mode the main buttons wear a layer of frost (drawn by CSS). When you click one, the ice
// cracks and shatters: cracks run across it, the frost breaks into flying shards, icicles drop, a puff of frost
// dust rises. The button works at once (nothing here ever delays or blocks a click). Then the frost grows back.
//
// The first half of this file is plain maths (cracks, shard physics) so it can be tested without a browser.
const r1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const GRAVITY = 1100;                            // px/s²

// Jagged crack lines running out from the hit point, kept inside the w x h box. Returns SVG path strings.
export function crackPaths(w, h, ox, oy, rnd = Math.random) {
  const paths = [];
  const n = 6 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.7;
    const len = Math.hypot(w, h) * (0.45 + rnd() * 0.35);
    const steps = 4 + Math.floor(rnd() * 3);
    let x = ox, y = oy, d = `M${r1(ox)} ${r1(oy)}`;
    for (let k = 1; k <= steps; k++) {
      const a = ang + (rnd() - 0.5) * 0.8, seg = len / steps;
      x = clamp(x + Math.cos(a) * seg, -1, w + 1); y = clamp(y + Math.sin(a) * seg, -1, h + 1);
      d += `L${r1(x)} ${r1(y)}`;
      if (k === 2 && rnd() < 0.6) {                    // a small side branch
        const b = a + (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 0.5), bl = seg * 0.9;
        paths.push(`M${r1(x)} ${r1(y)}L${r1(clamp(x + Math.cos(b) * bl, -1, w + 1))} ${r1(clamp(y + Math.sin(b) * bl, -1, h + 1))}`);
      }
    }
    paths.push(d);
  }
  return paths;
}

// A random 3 or 4 point shape for a shard, as a CSS clip-path.
export function shardPoly(rnd = Math.random) {
  const n = 3 + Math.floor(rnd() * 2), pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.9, rad = 38 + rnd() * 12;
    pts.push(`${Math.round(50 + Math.cos(a) * rad)}% ${Math.round(50 + Math.sin(a) * rad)}%`);
  }
  return `polygon(${pts.join(',')})`;
}

// Shards of the frost: they start inside the box and are thrown away from the hit point (a bit upwards), then fall.
export function makeShards(w, h, ox, oy, count, rnd = Math.random) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const x = rnd() * w, y = rnd() * h, size = 5 + rnd() * 10;
    let dx = x - ox, dy = y - oy;
    const dist = Math.hypot(dx, dy) || 1;
    dx /= dist; dy /= dist;
    const speed = 90 + rnd() * 230;
    out.push({
      kind: 'shard', x, y, w: size * (0.8 + rnd() * 0.9), h: size * (0.8 + rnd() * 0.9), poly: shardPoly(rnd),
      vx: dx * speed + (rnd() - 0.5) * 80, vy: dy * speed - 70 - rnd() * 130, vr: (rnd() - 0.5) * 900,
      delay: rnd() * 50, life: 650 + rnd() * 450,
    });
  }
  return out;
}
// Icicles that snap off the bottom edge and drop.
export function makeIcicleDrops(w, h, count, rnd = Math.random) {
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push({
      kind: 'icicle', x: w * (0.14 + rnd() * 0.72), y: h + 3, w: 3.5 + rnd() * 2.5, h: 8 + rnd() * 5, poly: 'polygon(0 0,100% 0,50% 100%)',
      vx: (rnd() - 0.5) * 50, vy: 10 + rnd() * 50, vr: (rnd() - 0.5) * 200, delay: rnd() * 140, life: 600 + rnd() * 250,
    });
  }
  return out;
}
// The path of one shard as animation keyframes (physics sampled every life/steps ms, opacity fades over the last 40%).
export function shardFrames(s, steps = 10) {
  const frames = [];
  for (let i = 0; i <= steps; i++) {
    const k = i / steps, t = (s.life / 1000) * k;
    frames.push({
      transform: `translate(${(s.vx * t).toFixed(1)}px,${(s.vy * t + 0.5 * GRAVITY * t * t).toFixed(1)}px) rotate(${(s.vr * t).toFixed(0)}deg) scale(${(1 - 0.35 * k).toFixed(2)})`,
      opacity: k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4),
      offset: k,
    });
  }
  return frames;
}

// ---------------------------------------------------------------------------------------------------------------
// The controller. level() says what is allowed right now: 'off' (no ice), 'static' (frost only, nothing moves: for
// "reduce motion" and low-end PCs) or 'full' (everything).
const ICE_SELECTOR = 'button.primary, button.tonal, .nav .pill, .side-act .pill';
const BREAK_AT = 90, BROKEN_FOR = 640, FREEZE_FOR = 1250;       // ms: when the frost breaks, how long it stays away, how long it takes to regrow

export function createIce({ level, selector = ICE_SELECTOR, doc = document }) {
  const html = doc.documentElement;
  let cur = 'off', fx = null, glintTimer = 0, thawTimer = 0, live = 0;
  const timers = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
  const hasAnim = () => typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';

  function mark() {                                      // dialogs sit in the browser's top layer, above any effect: leave them plain
    doc.querySelectorAll(selector).forEach((el) => {
      if (el.closest('dialog')) return;
      el.classList.add('ice');
      if (el.matches('.pill')) el.classList.add('ice-pill');
    });
  }
  function resetAll() {
    timers.forEach(clearTimeout); timers.clear();
    doc.querySelectorAll('.ice-broken,.ice-freezing,.ice-hit,.ice-glint').forEach((el) => el.classList.remove('ice-broken', 'ice-freezing', 'ice-hit', 'ice-glint'));
  }
  function wave() {                                      // when winter starts, the frost spreads over the buttons one after another
    const els = [...doc.querySelectorAll('.ice')];
    els.forEach((el, i) => { el.style.setProperty('--d', Math.min(i * 70, 560) + 'ms'); el.classList.add('ice-freezing'); });
    later(() => els.forEach((el) => { el.classList.remove('ice-freezing'); el.style.removeProperty('--d'); }), 2400);
  }
  function glint() {
    clearTimeout(glintTimer);
    if (cur !== 'full') return;
    glintTimer = setTimeout(() => {
      if (!doc.hidden && cur === 'full') {
        const list = [...doc.querySelectorAll('.ice')].filter((el) => el.offsetParent !== null && !el.matches('.ice-broken,.ice-freezing'));
        if (list.length) { const el = list[Math.floor(Math.random() * list.length)]; el.classList.add('ice-glint'); later(() => el.classList.remove('ice-glint'), 1000); }
      }
      glint();
    }, 4200 + Math.random() * 3800);
  }

  function layer() {
    if (fx && fx.isConnected) return fx;
    fx = doc.createElement('div');
    fx.id = 'ice-fx'; fx.setAttribute('aria-hidden', 'true');
    doc.body.append(fx);
    return fx;
  }
  function piece(box, css, frames, opts, life) {         // one animated bit of the effect: added, animated, removed
    const n = doc.createElement('div');
    n.className = 'ice-bit';
    Object.assign(n.style, css);
    box.append(n); live++;
    const done = () => { if (n.isConnected) { n.remove(); live--; } };
    if (hasAnim()) { const a = n.animate(frames, opts); a.onfinish = done; a.oncancel = done; }
    setTimeout(done, life + 500);
    return n;
  }

  function burst(el, e) {
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height || !hasAnim()) return;
    const mouse = e && e.detail > 0 && typeof e.clientX === 'number';
    const ox = mouse ? clamp(e.clientX - rect.left, 0, rect.width) : rect.width / 2;
    const oy = mouse ? clamp(e.clientY - rect.top, 0, rect.height) : rect.height / 2;
    const now = performance.now();
    if (el.__iceAt && now - el.__iceAt < 260) return;   // a double click does not need two explosions
    el.__iceAt = now;
    const box = layer(), room = Math.max(0, 70 - live), pill = el.classList.contains('ice-pill');
    const radius = getComputedStyle(el).borderRadius;

    el.classList.remove('ice-freezing', 'ice-hit'); void el.offsetWidth; el.classList.add('ice-hit');
    later(() => el.classList.remove('ice-hit'), 330);

    // 1. the flash where it was hit
    const R = Math.max(rect.width, rect.height) * 0.5;
    piece(box, { left: rect.left + ox - R + 'px', top: rect.top + oy - R + 'px', width: R * 2 + 'px', height: R * 2 + 'px', borderRadius: '50%',
      background: 'radial-gradient(circle, rgba(255,255,255,.9) 0%, rgba(200,230,255,.4) 32%, rgba(160,205,250,0) 62%)' },
      [{ opacity: 0.9, transform: 'scale(.35)' }, { opacity: 0, transform: 'scale(1.1)' }], { duration: 240, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }, 240);

    // 2. cracks run across the ice
    const wrap = piece(box, { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px', borderRadius: radius, overflow: 'hidden' },
      [{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }, 300);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('width', rect.width); svg.setAttribute('height', rect.height); svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    const paths = crackPaths(rect.width, rect.height, ox, oy);
    for (const [stroke, width] of [['rgba(120,185,255,.7)', 3], ['rgba(255,255,255,.98)', 1.1]]) {
      for (const d of paths) {
        const p = doc.createElementNS(NS, 'path');
        p.setAttribute('d', d); p.setAttribute('pathLength', '1'); p.setAttribute('fill', 'none'); p.setAttribute('stroke', stroke);
        p.setAttribute('stroke-width', width); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-dasharray', '1');
        svg.append(p);
        p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 110, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
      }
    }
    wrap.append(svg);

    // 3. the frost breaks: it vanishes from the button and turns into shards, icicles and dust
    later(() => {
      el.classList.remove('ice-freezing'); el.classList.add('ice-broken');
      const shards = makeShards(rect.width, rect.height, ox, oy, Math.min(room, pill ? 10 : 16)).concat(pill ? [] : makeIcicleDrops(rect.width, rect.height, Math.min(room, 5)));
      for (const s of shards) {
        const wrapper = piece(box, { left: rect.left + s.x - s.w / 2 + 'px', top: rect.top + s.y - s.h / 2 + 'px', width: s.w + 'px', height: s.h + 'px',
          filter: 'drop-shadow(0 0 2px rgba(150,205,255,.95))' },
          shardFrames(s), { duration: s.life, delay: s.delay, easing: 'linear', fill: 'both' }, s.life + s.delay);
        const inner = doc.createElement('div');
        inner.className = s.kind === 'icicle' ? 'ice-shard ice-icicle' : 'ice-shard';
        inner.style.clipPath = s.poly;
        wrapper.append(inner);
      }
      for (let i = 0; i < Math.min(room, 9); i++) {      // frost dust
        const a = Math.random() * Math.PI * 2, far = 18 + Math.random() * 38, size = 3 + Math.random() * 4;
        const x = rect.left + ox + (Math.random() - 0.5) * rect.width * 0.5, y = rect.top + oy + (Math.random() - 0.5) * rect.height * 0.5;
        piece(box, { left: x - size + 'px', top: y - size + 'px', width: size * 2 + 'px', height: size * 2 + 'px', borderRadius: '50%',
          background: 'radial-gradient(circle, #fff 0%, rgba(185,220,255,.85) 45%, rgba(160,205,250,0) 72%)' },
          [{ transform: 'translate(0,0) scale(.5)', opacity: 0.95 }, { transform: `translate(${Math.cos(a) * far}px,${Math.sin(a) * far - 14}px) scale(1.3)`, opacity: 0 }],
          { duration: 520 + Math.random() * 260, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' }, 800);
      }
    }, BREAK_AT);

    // 4. a moment later the frost grows back
    later(() => { el.classList.remove('ice-broken'); el.classList.add('ice-freezing'); }, BREAK_AT + BROKEN_FOR);
    later(() => el.classList.remove('ice-freezing'), BREAK_AT + BROKEN_FOR + FREEZE_FOR);
  }

  doc.addEventListener('click', (e) => {                 // capture phase and no preventDefault: the button's own action is untouched
    if (cur !== 'full') return;
    const btn = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!btn) return;
    const el = btn.classList.contains('ice') ? btn : btn.querySelector(':scope > .ice');
    if (el && el.isConnected) { try { burst(el, e); } catch (err) { console.error(err); } }
  }, true);

  return {
    get level() { return cur; },
    sync() {
      const next = level();
      if (next === cur) { if (next !== 'off') mark(); return; }
      const prev = cur;
      cur = next;
      clearTimeout(thawTimer); clearTimeout(glintTimer);
      if (next === 'off') {
        resetAll(); html.classList.remove('ice-anim');
        if (prev === 'full') { html.classList.add('thawing'); thawTimer = setTimeout(() => html.classList.remove('winter', 'thawing'), 650); }
        else html.classList.remove('winter', 'thawing');
        return;
      }
      html.classList.add('winter'); html.classList.remove('thawing');
      mark();
      if (next === 'static') { resetAll(); html.classList.remove('ice-anim'); return; }
      html.classList.add('ice-anim');
      if (prev === 'off') wave();
      glint();
    },
  };
}
