// Winter effects: a light snowfall on a transparent canvas that never takes clicks.
// The snow lives in a band along the TOP of the window: it starts above the edge, drifts down and melts away softly
// before it reaches the content, with a faint icy glow along the top edge. It never crosses the whole screen.
// Three kinds of flakes give it depth, so it reads as snow and not as a field of dots:
//   far   - small, sharp, slow and faint
//   crystal - real six-armed snowflakes that turn slowly (the ones you look at)
//   near  - big, soft and out of focus, a little faster, very faint
// A slow, changing breeze sways them all. The maths is exported on its own so it can be tested without a browser.
export const bandHeight = (h) => Math.round(Math.min(340, Math.max(170, h * 0.32)));   // how far down the snow reaches
export function flakeCount(w, band, light) {
  const n = Math.round((w * band) / 7500);
  return Math.max(14, Math.min(light ? 26 : 64, n));
}
// How visible a flake is at height y: it fades in just above the top edge, and melts away over the lower half of the band.
export function veil(y, band) {
  if (y >= band) return 0;
  const inn = Math.max(0, Math.min(1, (y + 24) / 48));
  const out = y < band * 0.45 ? 1 : Math.max(0, 1 - (y - band * 0.45) / (band * 0.55));
  return inn * out * out * (3 - 2 * out);
}

const KINDS = {
  far:     { r: [1.4, 2.6],  vy: [16, 28], a: [0.3, 0.55],   sw: [4, 10],  spin: 0,   breeze: 0.6 },
  crystal: { r: [7, 13],     vy: [22, 38], a: [0.6, 0.9],   sw: [8, 18],  spin: 0.7, breeze: 1 },
  near:    { r: [7, 13],     vy: [48, 72], a: [0.16, 0.3],  sw: [10, 22], spin: 0,   breeze: 1.5 },
};
const pick = (rnd, [lo, hi]) => lo + rnd() * (hi - lo);

// One flake: { kind, x, y, r (radius px), vy (px/s), ph/sw/sf (sway), a (opacity), rot, vr (turn, rad/s), b (breeze weight) }
export function newFlake(w, band, rnd = Math.random, atTop = false) {
  const roll = rnd();
  const kind = roll < 0.3 ? 'far' : roll < 0.72 ? 'crystal' : 'near';
  const k = KINDS[kind];
  return {
    kind, x: rnd() * w, y: atTop ? -20 - rnd() * 60 : rnd() * band * 0.9,
    r: pick(rnd, k.r), vy: pick(rnd, k.vy), ph: rnd() * 6.283, sw: pick(rnd, k.sw), sf: 0.4 + rnd() * 0.7,
    a: pick(rnd, k.a), rot: rnd() * 6.283, vr: k.spin ? (rnd() < 0.5 ? -1 : 1) * k.spin * (0.4 + rnd() * 0.6) : 0, b: k.breeze,
  };
}
export const breeze = (t) => 5 + 9 * Math.sin(t * 0.21) + 5 * Math.sin(t * 0.67 + 1.3);   // px/s, sometimes calm, sometimes a gust
export function stepFlake(f, dt, t, w, band, rnd = Math.random) {
  f.y += f.vy * dt;
  f.x += (Math.cos(f.ph + t * f.sf) * f.sw + breeze(t) * f.b) * dt;
  f.rot += f.vr * dt;
  if (f.y - f.r > band) Object.assign(f, newFlake(w, band, rnd, true));
  if (f.x > w + 20) f.x = -20; else if (f.x < -20) f.x = w + 20;
}

// ---- sprites: drawn once, stamped many times
function canvasOf(s) { const c = document.createElement('canvas'); c.width = c.height = s; return [c, c.getContext('2d')]; }
function softDisc(rgb, core, edge) {
  const s = 64, [c, g] = canvasOf(s);
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0, `rgba(${rgb},${core})`); grad.addColorStop(0.55, `rgba(${rgb},${edge})`); grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad; g.fillRect(0, 0, s, s);
  return c;
}
function crystal(rgb, width) {                          // six arms, each with two small side branches
  const s = 128, [c, g] = canvasOf(s), m = s / 2, R = s * 0.44;
  g.translate(m, m); g.strokeStyle = `rgba(${rgb},1)`; g.lineCap = 'round'; g.lineWidth = width;
  for (let i = 0; i < 6; i++) {
    g.save(); g.rotate((i * Math.PI) / 3);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -R);
    for (const at of [0.45, 0.72]) { const y = -R * at, len = R * (at === 0.45 ? 0.3 : 0.2); g.moveTo(0, y); g.lineTo(len * 0.8, y - len * 0.7); g.moveTo(0, y); g.lineTo(-len * 0.8, y - len * 0.7); }
    g.stroke(); g.restore();
  }
  g.beginPath(); g.arc(0, 0, width * 0.9, 0, 6.283); g.fillStyle = `rgba(${rgb},1)`; g.fill();
  return c;
}
function sprites(dark) {
  const rgb = dark ? '255,255,255' : '96,146,232';       // white on dark; an icy blue on light (white would vanish)
  return {
    far: softDisc(rgb, 1, dark ? 0.85 : 0.9),
    near: softDisc(rgb, dark ? 0.9 : 1, dark ? 0.55 : 0.7),
    crystal: crystal(rgb, dark ? 5 : 5.5),
  };
}

export function createSnow(canvas, { isDark, light }) {
  const ctx = canvas.getContext('2d');
  const isLight = () => (typeof light === 'function' ? light() : !!light);   // low-end PCs: fewer flakes, 30 frames a second, no hi-dpi
  let w = 0, band = 0, dpr = 1, flakes = [], raf = 0, last = 0, t = 0, img = sprites(isDark()), glow = null, running = false;

  function makeGlow() {                                  // a faint icy haze along the top edge, fading out inside the band
    const g = ctx.createLinearGradient(0, 0, 0, band);
    const rgb = isDark() ? '176,212,255' : '110,165,235';
    g.addColorStop(0, `rgba(${rgb},${isDark() ? 0.16 : 0.2})`);
    g.addColorStop(0.45, `rgba(${rgb},${isDark() ? 0.05 : 0.07})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    glow = g;
  }
  function resize() {
    dpr = isLight() ? 1 : Math.min(window.devicePixelRatio || 1, 2);   // crisp crystals on sharp screens
    w = Math.max(1, window.innerWidth); band = bandHeight(Math.max(1, window.innerHeight));
    canvas.style.height = band + 'px';                   // the canvas is only as tall as the snow band: cheap to clear and draw
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(band * dpr);
    const n = flakeCount(w, band, isLight());
    while (flakes.length < n) flakes.push(newFlake(w, band));
    flakes.length = n;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); makeGlow();
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (isLight() && now - last < 1000 / 30) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now; t += dt;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, band);
    for (const f of flakes) {
      stepFlake(f, dt, t, w, band);
      const v = veil(f.y, band);
      if (v <= 0.01) continue;
      ctx.globalAlpha = f.a * v;
      const d = f.r * 2, c = Math.cos(f.rot) * dpr, s = Math.sin(f.rot) * dpr;
      if (f.vr) ctx.setTransform(c, s, -s, c, f.x * dpr, f.y * dpr), ctx.drawImage(img[f.kind], -f.r, -f.r, d, d);
      else ctx.setTransform(dpr, 0, 0, dpr, 0, 0), ctx.drawImage(img[f.kind], f.x - f.r, f.y - f.r, d, d);
    }
    ctx.globalAlpha = 1;
  }
  let rz = 0;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (running) resize(); }, 150); });

  return {
    get running() { return running; },
    start() {
      if (running) return;
      running = true; resize(); last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf); raf = 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
    refreshTheme() { img = sprites(isDark()); if (running) makeGlow(); },
  };
}
