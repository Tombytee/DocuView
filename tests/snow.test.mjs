// Winter effects: the flake maths. (Drawing is checked in a real browser.)
import assert from 'node:assert/strict';
import { flakeCount, newFlake, stepFlake, breeze } from '../src/renderer/js/lib/snow.js';

assert.equal(flakeCount(100, 100, false), 14, 'never fewer than 14');
assert.equal(flakeCount(1100, 760, false), 32);
assert.equal(flakeCount(3840, 2160, false), 60, 'capped on big screens');
assert.equal(flakeCount(3840, 2160, true), 22, 'low-end mode uses far fewer flakes');

let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const W = 800, H = 600;
const kinds = { far: 0, crystal: 0, near: 0 };
for (let i = 0; i < 600; i++) {
  const f = newFlake(W, H, rnd);
  kinds[f.kind]++;
  assert.ok(f.x >= 0 && f.x <= W && f.y >= 0 && f.y <= H, 'starts inside the window');
  assert.ok(f.r >= 1.4 && f.r <= 13 && f.vy >= 16 && f.vy <= 72 && f.a >= 0.16 && f.a <= 0.9, 'size, speed and opacity stay in range');
  if (f.kind === 'far') assert.ok(f.r <= 2.6 && f.vr === 0, 'far flakes are small and do not spin');
  if (f.kind === 'crystal') assert.ok(f.r >= 7 && Math.abs(f.vr) > 0.1 && Math.abs(f.vr) <= 0.7, 'crystals are big enough to see and turn slowly');
  if (f.kind === 'near') assert.ok(f.r >= 7 && f.a <= 0.3, 'near flakes are big and faint (out of focus)');
}
assert.ok(kinds.crystal > kinds.far && kinds.far > 120 && kinds.near > 120, 'a mix of all three: ' + JSON.stringify(kinds));
let lo = 1e9, hi = -1e9;
for (let t = 0; t < 600; t += 0.5) { const b = breeze(t); lo = Math.min(lo, b); hi = Math.max(hi, b); }
assert.ok(lo < 0 && hi > 15 && hi < 25 && lo > -15, `the breeze changes and stays gentle: ${lo.toFixed(1)}..${hi.toFixed(1)}`);
assert.ok(newFlake(W, H, rnd, true).y < 0, 'a recycled flake starts above the window');

// run 60 seconds of snowfall: every flake stays alive, on screen sideways, and keeps coming back from the top
const flakes = Array.from({ length: 50 }, () => newFlake(W, H, rnd));
let recycled = 0;
for (let step = 0; step < 60 * 60; step++) {
  for (const f of flakes) {
    const y0 = f.y;
    stepFlake(f, 1 / 60, step / 60, W, H, rnd);
    if (f.y < y0) recycled++;
    assert.ok(Number.isFinite(f.x) && Number.isFinite(f.y));
    assert.ok(f.x >= -21 && f.x <= W + 21, 'wraps sideways instead of drifting away');
    assert.ok(f.y <= H + 14, 'never stays below the window');
  }
}
assert.ok(recycled > 50, 'flakes are reused from the top');
// a huge frame gap (the app was in the background) must not throw flakes far away: the caller clamps dt, flakes still move forward
const g = newFlake(W, H, rnd); const y1 = g.y; stepFlake(g, 0.05, 1, W, H, rnd);
assert.ok(g.y >= y1 || g.y < 0);
console.log('SNOW TESTS PASSED');
