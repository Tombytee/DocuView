// Ice on buttons: the maths of cracks and shards. (How it looks and behaves is checked in a real browser.)
import assert from 'node:assert/strict';
import { crackPaths, makeShards, makeIcicleDrops, makeClumps, icicleSpec, iciclePath, sparklePoints, shardPoly, shardFrames, GRAVITY } from '../src/renderer/js/lib/ice.js';

let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const nums = (d) => (d.match(/-?\d+(\.\d+)?/g) || []).map(Number);

// ---- cracks: all inside the button, running out of the hit point, never broken paths
for (const [w, h] of [[40, 24], [56, 32], [170, 40], [240, 40], [18, 18]]) {
  for (let i = 0; i < 40; i++) {
    const ox = rnd() * w, oy = rnd() * h;
    const paths = crackPaths(w, h, ox, oy, rnd);
    assert.ok(paths.length >= 6 && paths.length <= 16, `${paths.length} cracks`);
    let fromHit = 0;
    for (const d of paths) {
      assert.match(d, /^M-?[\d.]+ -?[\d.]+(L-?[\d.]+ -?[\d.]+)+$/, 'a valid path: ' + d);
      const n = nums(d);
      for (let k = 0; k < n.length; k += 2) assert.ok(n[k] >= -1.01 && n[k] <= w + 1.01 && n[k + 1] >= -1.01 && n[k + 1] <= h + 1.01, 'stays inside the button');
      if (Math.abs(n[0] - ox) < 0.06 && Math.abs(n[1] - oy) < 0.06) fromHit++;
    }
    assert.ok(fromHit >= 6, 'the main cracks start at the hit point');
  }
}

// ---- shards
for (let i = 0; i < 30; i++) {
  const w = 60 + rnd() * 180, h = 28 + rnd() * 14, ox = rnd() * w, oy = rnd() * h;
  const sh = makeShards(w, h, ox, oy, 16, rnd);
  assert.equal(sh.length, 16);
  let outward = 0;
  for (const s of sh) {
    assert.ok(s.x >= 0 && s.x <= w && s.y >= 0 && s.y <= h, 'starts inside the button');
    assert.ok(s.w >= 3 && s.w <= 31 && s.h >= 3 && s.h <= 31, 'size');
    assert.ok(s.life >= 650 && s.life <= 1100 && s.delay >= 0 && s.delay < 60, 'timing');
    assert.match(s.poly, /^polygon\((\d+% \d+%,?){3,4}\)$/);
    if ((s.x - ox) * s.vx + (s.y - oy) * (s.vy + 200) >= -1) outward++;   // (the upward kick is up to 200 px/s)
  }
  assert.ok(outward >= 12, 'most shards are thrown away from the hit point: ' + outward);
}
assert.deepEqual(makeShards(50, 30, 10, 10, 0, rnd), [], 'zero shards when the cap is reached');
assert.equal(makeShards(50, 30, 10, 10, 5, rnd).length, 5);

const ic = makeIcicleDrops(120, 40, 5, rnd);
assert.equal(ic.length, 5);
for (const s of ic) {
  assert.ok(s.x >= 120 * 0.14 - 0.01 && s.x <= 120 * 0.86 + 0.01 && s.y > 40, 'icicles drop from the bottom edge');
  assert.equal(s.poly, 'polygon(0 0,100% 0,50% 100%)', 'a downward point');
  assert.ok(s.vy > 0, 'they fall');
}
for (let i = 0; i < 200; i++) assert.match(shardPoly(rnd), /^polygon\(/);

// ---- flight: gravity pulls every shard down, it fades to nothing, and the numbers stay sane
const s0 = { vx: 100, vy: -150, vr: 300, life: 800 };
const fr = shardFrames(s0);
assert.equal(fr.length, 11);
assert.equal(fr[0].offset, 0); assert.equal(fr[10].offset, 1);
assert.equal(fr[0].opacity, 1); assert.equal(fr[10].opacity, 0, 'ends invisible');
assert.equal(fr[0].transform, 'translate(0.0px,0.0px) rotate(0deg) scale(1.00)');
const ys = fr.map((f) => parseFloat(f.transform.match(/translate\([^,]+,([^p]+)px\)/)[1]));
const t = 0.8; assert.ok(Math.abs(ys[10] - (-150 * t + 0.5 * GRAVITY * t * t)) < 0.2, 'follows the physics');
assert.ok(ys[10] > 0, 'it ends below where it started: it fell');
const peak = Math.min(...ys); assert.ok(peak < 0 && ys.indexOf(peak) > 0 && ys.indexOf(peak) < 10, 'goes up first, then down');
for (let i = 1; i < fr.length; i++) assert.ok(fr[i].opacity <= fr[i - 1].opacity + 1e-9, 'only fades, never brightens');

// ---- the three grades of shard: some fine, most medium, a few big
{
  const sh = makeShards(160, 40, 80, 20, 3000, rnd);
  const small = sh.filter((s) => Math.max(s.w, s.h) < 9).length, big = sh.filter((s) => Math.max(s.w, s.h) > 15).length;
  assert.ok(small > 600 && big > 150 && big < small, `a mix of sizes: ${small} fine, ${big} big`);
}

// ---- icicles: the row under the button
for (let i = 0; i < 100; i++) {
  const spec = icicleSpec(rnd);
  assert.equal(spec.length, 9);
  let lastX = -1;
  for (const s of spec) {
    assert.ok(s.x > lastX && s.x >= 0 && s.x <= 100, 'spread left to right, inside the box');
    assert.ok(s.len >= 4 && s.len <= 15.01 && s.w >= 3.2 && s.w <= 5.4, 'length and width in range');
    lastX = s.x;
  }
  assert.ok(new Set(spec.map((s) => s.len)).size >= 6, 'the icicles are not all the same length');
  const d = iciclePath(spec);
  assert.equal((d.match(/M/g) || []).length, 9);
  assert.equal((d.match(/Z/g) || []).length, 9);
  const pts = nums(d);
  for (let k = 0; k < pts.length; k += 2) assert.ok(pts[k] >= -3 && pts[k] <= 103 && pts[k + 1] >= 0 && pts[k + 1] <= 16, 'the path stays in the 100 x 16 box');
}

// ---- snow clumps fall off the cap, sparkles stay near the button
for (let i = 0; i < 40; i++) {
  const w = 120 + rnd() * 80;
  for (const c of makeClumps(w, 6, rnd)) {
    assert.ok(c.x >= w * 0.1 - 0.01 && c.x <= w * 0.9 + 0.01 && c.y < 0, 'clumps start on the cap, above the top edge');
    assert.ok(c.w >= 5 && c.w <= 10.01 && c.poly === 'circle(50%)' && c.vy < 0, 'round, and popped up a little first');
  }
  const h = 36 + rnd() * 8;
  const sp = sparklePoints(w, h, 6, rnd);
  assert.equal(sp.length, 6);
  for (const p of sp) assert.ok(p.x >= -6.1 && p.x <= w + 6.1 && p.y >= -8.1 && p.y <= h + 8.1 && p.size >= 8 && p.size <= 16.1 && p.life >= 450 && p.life <= 750 && p.delay <= 250, 'sparkle near the button');
}
assert.deepEqual(makeClumps(100, 0, rnd), []); assert.deepEqual(sparklePoints(100, 40, 0, rnd), []);
console.log('ICE TESTS PASSED');
