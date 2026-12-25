import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAWINGS, zoo } from '../tools/zoo.mjs';
import { pack, unpack, simplify, SHEET } from '../src/draw.js';
import { creatureFrom, cutCreature } from '../src/creature.js';
import { keepJoined } from '../src/mesh.js';
import { CELLS } from '../src/brain.js';
import { TEXTS } from '../src/text.js';

test('every drawing becomes one joined body', () => {
  for (const name of Object.keys(DRAWINGS)) {
    const { body, tris, rest } = zoo(name);
    assert.ok(body.n > 25 && body.n < 160, `${name} has ${body.n} points`);
    assert.equal(keepJoined(tris).length, tris.length, `${name} is in pieces`);
    for (const [a, b, c] of tris) {
      const area = (rest[2 * b] - rest[2 * a]) * (rest[2 * c + 1] - rest[2 * a + 1]) - (rest[2 * b + 1] - rest[2 * a + 1]) * (rest[2 * c] - rest[2 * a]);
      assert.ok(Math.abs(area) > 1e-6, `${name} has a flat triangle`);
    }
  }
});

test('a dot is not a body', () => assert.equal(creatureFrom({ ops: [{ c: '#2b2a3a', r: 3, p: [100, 100] }], eyes: null }), null));

test('a link carries the whole drawing', () => {
  for (const [name, drawing] of Object.entries(DRAWINGS)) {
    const back = unpack(pack(drawing));
    assert.equal(back.ops.length, drawing.ops.length, name);
    assert.equal(pack(back), pack(drawing), name);
    back.ops.forEach((op, i) => { assert.equal(op.c, drawing.ops[i].c); (op.p || op.at).forEach((v, k) => assert.ok(Math.abs(v - (drawing.ops[i].p || drawing.ops[i].at)[k]) <= 1)); });
  }
});

test('a broken link is nothing, and never an error', () => {
  const good = pack(DRAWINGS.cat);
  for (const bad of ['', '#', 'hello', '<script>', good.slice(1), 'A'.repeat(1e6), null, undefined]) assert.equal(unpack(bad), null);
  for (let i = 1; i < good.length; i += 3) {
    const d = unpack(good.slice(0, i) + 'z' + good.slice(i + 1));
    if (d) for (const op of d.ops) for (const v of op.p || op.at) assert.ok(v >= 0 && v < SHEET);
  }
});

test('simplify keeps the shape of a line', () => {
  const p = Array.from({ length: 400 }, (_, i) => (i % 2 ? 100 + 40 * Math.sin(i / 40) : i / 2.2)), q = simplify(p);
  assert.ok(q.length < p.length / 3);
  for (let i = 0; i < p.length; i += 2) {
    let near = Infinity;
    for (let k = 0; k + 3 < q.length; k += 2) { const dx = q[k + 2] - q[k], dy = q[k + 3] - q[k + 1], t = Math.max(0, Math.min(1, ((p[i] - q[k]) * dx + (p[i + 1] - q[k + 1]) * dy) / (dx * dx + dy * dy))); near = Math.min(near, Math.hypot(p[i] - q[k] - t * dx, p[i + 1] - q[k + 1] - t * dy)); }
    assert.ok(near < 1.6);
  }
});

test('a cut keeps what the rest of the body knows', () => {
  const cat = zoo('cat'), { body, senses, rest } = cat, w = Float64Array.from({ length: CELLS * senses.inputs + body.ns * (CELLS + 1) }, (_, i) => i);
  // Across the hind leg, a little above the ground.
  let low = Infinity, left = Infinity;
  for (let i = 0; i < body.n; i++) { low = Math.min(low, rest[2 * i + 1]); left = Math.min(left, rest[2 * i]); }
  const done = cutCreature(cat, rest, [left - 0.1, low + 0.14, left + 0.39, low + 0.14], [w]);
  assert.ok(done && done.loose.length >= 1);
  const now = done.creature.body;
  assert.ok(now.n < body.n && now.n > body.n / 2);
  assert.equal(done.knows[0].length, CELLS * done.creature.senses.inputs + now.ns * (CELLS + 1));
  assert.deepEqual(done.knows[0].slice(0, CELLS * senses.inputs), w.slice(0, CELLS * senses.inputs));
  for (let e = 0; e < now.ns; e++) {
    const old = [done.old[now.a[e]], done.old[now.b[e]]].sort((a, b) => a - b).join(), row = done.knows[0][CELLS * senses.inputs + e * (CELLS + 1)];
    const was = (row - CELLS * senses.inputs) / (CELLS + 1);
    assert.equal([body.a[was], body.b[was]].sort((a, b) => a - b).join(), old);
  }
  assert.equal(cutCreature(cat, rest, [left - 1, low, left - 0.5, low], [w]), null);
});

test('both languages say the same things', () => {
  const shape = (o) => (Array.isArray(o) ? o.map(shape) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, shape(v)]).sort()) : typeof o);
  assert.deepEqual(shape(TEXTS.tr), shape(TEXTS.en));
});
