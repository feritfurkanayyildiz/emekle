// From a drawing to somebody: body, senses, eyes, and what is left of all that after a cut with the scissors.

import { netFromMask, keepJoined } from './mesh.js';
import { makeBody } from './physics.js';
import { makeSenses, CELLS } from './brain.js';
import { cutOut, findEyes, SHEET } from './draw.js';

/** Returns null when the drawing is too small to be a body. */
export function creatureFrom(drawing) {
  const cut = cutOut(drawing);
  if (cut.size < 350) return null;
  const net = netFromMask(cut.mask, SHEET, SHEET, 80);
  if (!net) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const p = net.points;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  const f = 1 / Math.max(x1 - x0, y1 - y0), mid = (x0 + x1) / 2;       // one metre, whatever the size on paper
  const rest = p.map((c, i) => (i % 2 ? (y1 - c) * f : (c - mid) * f));
  const eyes = (drawing.eyes || findEyes(cut.mask) || []).map(([x, y, r]) => [(x - mid) * f, (y1 - y) * f, r * f]);
  // Where a point of the body is found on the sheet, for the picture.
  const sheet = (x, y) => [(x / f + mid) / SHEET, (y1 - y / f) / SHEET];
  return assemble({ drawing, loop: net.loop, inside: cut.inside, sheet, eyes, spacing: net.spacing * f }, rest, net.tris, null);
}

function assemble(origin, rest, tris, feel) {
  const body = makeBody(rest, tris.flat()), senses = makeSenses(body, feel);
  const eyes = [];
  for (const [x, y, r] of origin.eyes) {
    let best = null, off = Infinity;
    tris.forEach((t, k) => {
      const [a, b, c] = t, ax = rest[2 * a], ay = rest[2 * a + 1], bx = rest[2 * b] - ax, by = rest[2 * b + 1] - ay, cx = rest[2 * c] - ax, cy = rest[2 * c + 1] - ay;
      const D = bx * cy - by * cx, u = ((x - ax) * cy - (y - ay) * cx) / D, v = (bx * (y - ay) - by * (x - ax)) / D;
      const out = Math.max(0, -u, -v, u + v - 1);
      if (out < off) { off = out; best = { tri: k, u, v, r }; }
    });
    if (best && off < 0.6) eyes.push(best);
  }
  return { origin, rest: Float64Array.from(rest), tris, body, senses, eyes };
}

/** Where an eye is right now. */
export function eyeAt(creature, eye, x) {
  const [a, b, c] = creature.tris[eye.tri], w = 1 - eye.u - eye.v;
  return [w * x[2 * a] + eye.u * x[2 * b] + eye.v * x[2 * c], w * x[2 * a + 1] + eye.u * x[2 * b + 1] + eye.v * x[2 * c + 1]];
}

const cross = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
const meet = (ax, ay, bx, by, cx, cy, dx, dy) => cross(ax, ay, bx, by, cx, cy) * cross(ax, ay, bx, by, dx, dy) < 0 && cross(cx, cy, dx, dy, ax, ay) * cross(cx, cy, dx, dy, bx, by) < 0;

/**
 * Cuts along a line through the pose x. Returns the larger part, which keeps what it knows, and the parts that fall off.
 * Returns null when the line does not divide the body.
 */
export function cutCreature(creature, x, line, brains) {
  const { tris, rest, senses, body } = creature, [x0, y0, x1, y1] = line;
  const whole = tris.filter((t) => ![[0, 1], [1, 2], [2, 0]].some(([i, j]) => meet(x0, y0, x1, y1, x[2 * t[i]], x[2 * t[i] + 1], x[2 * t[j]], x[2 * t[j] + 1])));
  if (whole.length === tris.length) return null;
  const main = keepJoined(whole), mainSet = new Set(main);
  let others = whole.filter((t) => !mainSet.has(t));
  if (others.length < 2 || main.length < 8) return null;
  const parts = [];
  while (others.length && parts.length < 4) { const part = keepJoined(others), set = new Set(part); others = others.filter((t) => !set.has(t)); if (part.length > 1) parts.push(part); }
  const piece = (list, feel) => {
    const old = [], name = new Map(), points = [];
    const out = list.map((t) => t.map((p) => { if (!name.has(p)) { name.set(p, old.length); old.push(p); points.push(rest[2 * p], rest[2 * p + 1]); } return name.get(p); }));
    const c = assemble({ ...creature.origin, eyes: feel ? creature.origin.eyes : [] }, points, out, feel && feel.map((p) => (p < 0 || !name.has(p) ? -1 : name.get(p))));
    return { creature: c, old, name };
  };
  const kept = piece(main, [...senses.feel]);
  // Eyes on the part that fell off are gone from the rest.
  kept.creature.eyes = kept.creature.eyes.filter((e) => e.u > -0.35 && e.v > -0.35 && e.u + e.v < 1.35);
  // Every spring that is still there keeps its line in the brain.
  const row = new Map();
  for (let e = 0; e < body.ns; e++) row.set(`${body.a[e]},${body.b[e]}`, e);
  const now = kept.creature.body, head = CELLS * senses.inputs, from = new Int32Array(now.ns);
  for (let e = 0; e < now.ns; e++) { const a = kept.old[now.a[e]], b = kept.old[now.b[e]]; from[e] = row.get(a < b ? `${a},${b}` : `${b},${a}`); }
  const knows = brains.map((w) => {
    const out = new Float64Array(head + now.ns * (CELLS + 1));
    out.set(w.subarray(0, head));
    for (let e = 0; e < now.ns; e++) out.set(w.subarray(head + from[e] * (CELLS + 1), head + (from[e] + 1) * (CELLS + 1)), head + e * (CELLS + 1));
    return out;
  });
  return { ...kept, knows, loose: parts.map((p) => piece(p, null)) };
}
