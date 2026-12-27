// Tests for the v1.15 helpers: saved places (resume), pinned files and the command-palette search.
import assert from 'node:assert/strict';
import { createPlaces } from '../src/renderer/js/lib/places.js';
import { createPins } from '../src/renderer/js/lib/pins.js';
import { score, rank } from '../src/renderer/js/lib/fuzzy.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), raw: m }; };

// ---- places
{
  const s = mem(), p = createPlaces(s, 3);
  assert.equal(p.get('/a.pdf', 10), null, 'nothing saved yet');
  p.set('/a.pdf', { page: 7, ratio: 0.4321987, zoom: 1.5, mode: 'fixed', size: 10 }, 1);
  const g = p.get('/a.pdf', 10);
  assert.deepEqual(g, { page: 7, ratio: 0.4322, zoom: 1.5, mode: 'fixed' });
  assert.equal(p.get('/a.pdf', 11), null, 'a file whose size changed is another file');
  assert.ok(p.get('/a.pdf') !== null, 'no size given: still found');
  p.set('/b', { page: 1, ratio: 0, zoom: 1, mode: 'width', size: 1 }, 2);
  p.set('/c', { page: 1, ratio: 0, zoom: 1, mode: 'width', size: 1 }, 3);
  p.set('/d', { page: 1, ratio: 0, zoom: 1, mode: 'width', size: 1 }, 4);
  assert.equal(p.count(), 3, 'capped');
  assert.equal(p.get('/a.pdf'), null, 'the oldest one is forgotten first');
  p.remove('/b'); assert.equal(p.count(), 2);
  p.clear(); assert.equal(p.count(), 0);
}
{ // damaged or hostile storage never throws and never returns junk
  const s = mem(); s.setItem('docuview.places', '{not json');
  const p = createPlaces(s); assert.equal(p.get('/x'), null); assert.equal(p.count(), 0);
  s.setItem('docuview.places', JSON.stringify([1, 2]));
  assert.equal(createPlaces(s).count(), 0, 'an array is not a map');
  s.setItem('docuview.places', JSON.stringify({ '/x': { pg: 'abc', r: 99, z: -5, m: 'evil' } }));
  assert.deepEqual(createPlaces(s).get('/x'), { page: 1, ratio: 1, zoom: 0.1, mode: 'width' }, 'values are clamped');
  const full = { getItem: () => null, setItem() { throw new Error('quota'); } };
  createPlaces(full).set('/x', { page: 1, ratio: 0, zoom: 1, mode: 'width', size: 1 });   // must not throw
}

// ---- pins
{
  const s = mem(), p = createPins(s, 2);
  const f = (n) => ({ path: '/' + n, name: n, ext: 'pdf', size: 5 });
  assert.equal(p.toggle(f('a')), true); assert.equal(p.has('/a'), true);
  assert.equal(p.toggle(f('b')), true);
  assert.deepEqual(p.list().map((e) => e.name), ['b', 'a'], 'newest first');
  assert.equal(p.toggle(f('c')), null, 'a full list says so and drops nothing');
  assert.equal(p.list().length, 2);
  assert.equal(p.toggle(f('a')), false); assert.equal(p.has('/a'), false);
  p.remove('/b'); assert.equal(p.list().length, 0);
  p.toggle(f('z')); p.clear(); assert.equal(p.list().length, 0);
  s.setItem('docuview.pins', JSON.stringify([{ path: '/ok', name: 'ok' }, { path: 5 }, null, 'x']));
  assert.deepEqual(createPins(s).list().map((e) => e.path), ['/ok'], 'bad entries are skipped');
  s.setItem('docuview.pins', '}{'); assert.deepEqual(createPins(s).list(), []);
}

// ---- fuzzy search
{
  assert.ok(score('zoom', 'Zoom in') > 0);
  assert.ok(score('zin', 'Zoom in') >= 0, 'letters spread out still match');
  assert.equal(score('qq', 'Zoom in'), -1);
  assert.ok(score('in zoom', 'Zoom in') >= 0, 'words in any order');
  assert.ok(score('zoom', 'Zoom in') > score('zoom', 'Reduce the zoom'), 'a word at the start ranks higher');
  assert.equal(score('', 'anything'), 0);
  const items = ['Open file', 'Go to Settings', 'Toggle dark theme', 'Send feedback', 'Fit page'];
  assert.equal(rank(items, 'set', (x) => x)[0], 'Go to Settings');
  assert.equal(rank(items, 'dark', (x) => x)[0], 'Toggle dark theme');
  assert.deepEqual(rank(items, '', (x) => x), items, 'empty query keeps the order');
  assert.deepEqual(rank(items, 'zzzz', (x) => x), []);
  assert.equal(rank(['a.pdf', 'b.pdf'], 'pdf', (x) => x)[0], 'a.pdf', 'ties keep the original order');
}
console.log('PLACES TESTS PASSED');
