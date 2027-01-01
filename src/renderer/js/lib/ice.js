// Ice on the "Browse files" button. In winter mode this one button wears frost (drawn by CSS), a little snow cap on top
// and icicles underneath. Click it and the ice cracks and shatters: a shock ring, cracks across the frost, flying
// shards, icicles and snow clumps that drop, sparkles and a puff of frost dust. The button works at once (nothing
// here ever delays or blocks a click). A moment later the frost grows back and twinkles.
//
// The first half of this file is plain maths (cracks, shard physics, icicle shapes) so it can be tested without a browser.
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
// Sizes come in three grades (fine, medium, a few big pieces) so the break looks like real ice.
export function makeShards(w, h, ox, oy, count, rnd = Math.random) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const x = rnd() * w, y = rnd() * h, grade = rnd();
    const size = grade < 0.45 ? 4 + rnd() * 3 : grade < 0.85 ? 7 + rnd() * 5 : 12 + rnd() * 6;   // 4..18 px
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

// ---- icicles: the shape of the row hanging from the bottom edge (an SVG path in a 100 x 16 box)
export function icicleSpec(rnd = Math.random) {
  const n = 9, out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      x: r1(((i + 0.5) / n) * 100 + (rnd() - 0.5) * 4),            // % along the edge
      len: r1(4 + rnd() * 9 + (i % 3 === 1 ? 2 : 0)),               // 4..15
      w: r1(3.2 + rnd() * 2.2),                                     // width at the top
    });
  }
  return out;
}
export function iciclePath(spec) {                     // each icicle is a slightly curved spike
  return spec.map((s) =>
    `M${r1(s.x - s.w / 2)} 0Q${r1(s.x - s.w * 0.15)} ${r1(s.len * 0.6)} ${r1(s.x)} ${r1(s.len)}Q${r1(s.x + s.w * 0.15)} ${r1(s.len * 0.6)} ${r1(s.x + s.w / 2)} 0Z`).join('');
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
// Lumps of snow that fall off the snow cap on top of the button.
export function makeClumps(w, count, rnd = Math.random) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const s = 5 + rnd() * 5;
    out.push({
      kind: 'clump', x: w * (0.1 + rnd() * 0.8), y: -3, w: s, h: s, poly: 'circle(50%)',
      vx: (rnd() - 0.5) * 120, vy: -40 - rnd() * 60, vr: (rnd() - 0.5) * 200, delay: rnd() * 60, life: 600 + rnd() * 300,
    });
  }
  return out;
}
// Sparkles: little four-point stars that flash on and around the button.
export function sparklePoints(w, h, count, rnd = Math.random) {
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push({ x: r1(-6 + rnd() * (w + 12)), y: r1(-8 + rnd() * (h + 16)), size: r1(8 + rnd() * 8), delay: Math.round(rnd() * 250), life: Math.round(450 + rnd() * 300) });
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
const ICE_SELECTOR = '#b-open-big';
const BREAK_AT = 90, BROKEN_FOR = 680, FREEZE_FOR = 1300;   // ms: when the frost breaks, how long it stays away, how long it takes to regrow

export function createIce({ level, selector = ICE_SELECTOR, doc = document }) {
  const html = doc.documentElement;
  let cur = 'off', fx = null, glintTimer = 0, thawTimer = 0, live = 0;
  const timers = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
  const hasAnim = () => typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';
  const room = () => Math.max(0, 70 - live);             // never more than 70 pieces flying at once, however fast you click

  function decorate(el) {                                // the snow cap and the icicles are two small decorations inside the button
    if (el.querySelector(':scope > .ice-cap')) return;
    const cap = doc.createElement('span');
    cap.className = 'ice-cap'; cap.setAttribute('aria-hidden', 'true');
    const drip = doc.createElement('span');
    drip.className = 'ice-drip'; drip.setAttribute('aria-hidden', 'true');
    const NS = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 16'); svg.setAttribute('preserveAspectRatio', 'none');
    const defs = doc.createElementNS(NS, 'defs');
    const grad = doc.createElementNS(NS, 'linearGradient');
    grad.setAttribute('id', 'ice-drip-grad'); grad.setAttribute('x1', '0'); grad.setAttribute('y1', '0'); grad.setAttribute('x2', '0'); grad.setAttribute('y2', '1');
    for (const [o, c] of [['0', '#ffffff'], ['0.55', '#bcdcfd'], ['1', '#7eb0ec']]) {
      const st = doc.createElementNS(NS, 'stop'); st.setAttribute('offset', o); st.setAttribute('stop-color', c); grad.append(st);
    }
    defs.append(grad);
    const path = doc.createElementNS(NS, 'path');
    path.setAttribute('d', iciclePath(icicleSpec())); path.setAttribute('fill', 'url(#ice-drip-grad)');
    svg.append(defs, path); drip.append(svg);
    el.append(cap, drip);
    el.addEventListener('pointermove', (e) => {          // the frost thins out around the pointer, as if warmed by a breath
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', Math.round(e.clientX - r.left) + 'px'); el.style.setProperty('--my', Math.round(e.clientY - r.top) + 'px');
    }, { passive: true });
  }
  function mark() {                                      // dialogs sit in the browser's top layer, above any effect: leave them plain
    doc.querySelectorAll(selector).forEach((el) => {
      if (el.closest('dialog')) return;
      el.classList.add('ice'); decorate(el);
    });
  }
  function resetAll() {
    timers.forEach(clearTimeout); timers.clear();
    doc.querySelectorAll('.ice-broken,.ice-freezing,.ice-hit,.ice-glint').forEach((el) => el.classList.remove('ice-broken', 'ice-freezing', 'ice-hit', 'ice-glint'));
  }
  function wave() {                                      // when winter starts, the frost spreads over the button
    const els = [...doc.querySelectorAll('.ice')];
    els.forEach((el) => { el.style.setProperty('--d', '0ms'); el.classList.add('ice-freezing'); });
    later(() => els.forEach((el) => { el.classList.remove('ice-freezing'); el.style.removeProperty('--d'); }), 2600);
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
    }, 3800 + Math.random() * 3400);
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
  function flyer(box, rect, s, extra) {                  // a shard / icicle / clump: a glowing wrapper with a clipped shape inside
    const wrapper = piece(box, { left: rect.left + s.x - s.w / 2 + 'px', top: rect.top + s.y - s.h / 2 + 'px', width: s.w + 'px', height: s.h + 'px',
      filter: 'drop-shadow(0 0 2px rgba(150,205,255,.95))' },
      shardFrames(s), { duration: s.life, delay: s.delay, easing: 'linear', fill: 'both' }, s.life + s.delay);
    const inner = doc.createElement('div');
    inner.className = 'ice-shard' + (s.kind === 'icicle' ? ' ice-icicle' : s.kind === 'clump' ? ' ice-clump' : '');
    inner.style.clipPath = s.poly;
    wrapper.append(inner);
  }
  function sparkles(box, rect, count) {
    for (const s of sparklePoints(rect.width, rect.height, Math.min(count, room()))) {
      const w = piece(box, { left: rect.left + s.x - s.size / 2 + 'px', top: rect.top + s.y - s.size / 2 + 'px', width: s.size + 'px', height: s.size + 'px',
        filter: 'drop-shadow(0 0 3px rgba(175,220,255,1))' },
        [{ transform: 'scale(0) rotate(0deg)', opacity: 0 }, { transform: 'scale(1) rotate(45deg)', opacity: 1, offset: 0.4 }, { transform: 'scale(0) rotate(90deg)', opacity: 0 }],
        { duration: s.life, delay: s.delay, easing: 'ease-in-out', fill: 'both' }, s.life + s.delay);
      const inner = doc.createElement('div');
      inner.className = 'ice-spark';
      w.append(inner);
    }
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
    const box = layer();
    const radius = getComputedStyle(el).borderRadius;

    el.classList.remove('ice-freezing', 'ice-hit'); void el.offsetWidth; el.classList.add('ice-hit');
    later(() => el.classList.remove('ice-hit'), 330);

    // 1. the flash and a shock ring where it was hit
    const R = Math.max(rect.width, rect.height) * 0.5;
    piece(box, { left: rect.left + ox - R + 'px', top: rect.top + oy - R + 'px', width: R * 2 + 'px', height: R * 2 + 'px', borderRadius: '50%',
      background: 'radial-gradient(circle, rgba(255,255,255,.9) 0%, rgba(200,230,255,.4) 32%, rgba(160,205,250,0) 62%)' },
      [{ opacity: 0.9, transform: 'scale(.35)' }, { opacity: 0, transform: 'scale(1.1)' }], { duration: 240, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }, 240);
    const RR = Math.max(rect.width, rect.height) * 0.34;
    piece(box, { left: rect.left + ox - RR + 'px', top: rect.top + oy - RR + 'px', width: RR * 2 + 'px', height: RR * 2 + 'px', borderRadius: '50%',
      border: '2px solid rgba(205,232,255,.95)', boxShadow: '0 0 8px rgba(160,210,255,.8), inset 0 0 8px rgba(160,210,255,.5)' },
      [{ opacity: 0.85, transform: 'scale(.15)' }, { opacity: 0, transform: 'scale(1.5)' }], { duration: 460, easing: 'cubic-bezier(.15,.7,.25,1)', fill: 'forwards' }, 460);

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

    // 3. the ice breaks: shards, icicles and snow clumps fly, sparkles flash, frost dust rises
    later(() => {
      el.classList.remove('ice-freezing'); el.classList.add('ice-broken');
      const nS = Math.min(room(), 22), nI = Math.min(Math.max(0, room() - nS), 6), nC = Math.min(Math.max(0, room() - nS - nI), 6);
      const pieces = makeShards(rect.width, rect.height, ox, oy, nS).concat(makeIcicleDrops(rect.width, rect.height, nI), makeClumps(rect.width, nC));
      for (const s of pieces) flyer(box, rect, s);
      sparkles(box, rect, 6);
      for (let i = 0; i < Math.min(room(), 9); i++) {     // frost dust
        const a = Math.random() * Math.PI * 2, far = 18 + Math.random() * 38, size = 3 + Math.random() * 4;
        const x = rect.left + ox + (Math.random() - 0.5) * rect.width * 0.5, y = rect.top + oy + (Math.random() - 0.5) * rect.height * 0.5;
        piece(box, { left: x - size + 'px', top: y - size + 'px', width: size * 2 + 'px', height: size * 2 + 'px', borderRadius: '50%',
          background: 'radial-gradient(circle, #fff 0%, rgba(185,220,255,.85) 45%, rgba(160,205,250,0) 72%)' },
          [{ transform: 'translate(0,0) scale(.5)', opacity: 0.95 }, { transform: `translate(${Math.cos(a) * far}px,${Math.sin(a) * far - 14}px) scale(1.3)`, opacity: 0 }],
          { duration: 520 + Math.random() * 260, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' }, 800);
      }
    }, BREAK_AT);

    // 4. a moment later the frost grows back, and twinkles when it is done
    later(() => { el.classList.remove('ice-broken'); el.classList.add('ice-freezing'); }, BREAK_AT + BROKEN_FOR);
    later(() => {
      const r = el.getBoundingClientRect();
      if (r.width && cur === 'full') sparkles(layer(), r, 3);
    }, BREAK_AT + BROKEN_FOR + FREEZE_FOR - 280);
    later(() => el.classList.remove('ice-freezing'), BREAK_AT + BROKEN_FOR + FREEZE_FOR);
  }

  doc.addEventListener('click', (e) => {                 // capture phase and no preventDefault: the button's own action is untouched
    if (cur !== 'full') return;
    const el = e.target && e.target.closest ? e.target.closest('button.ice') : null;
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
