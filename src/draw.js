// A drawing is a list of crayon lines and fills on a sheet of 200 by 200 units.
//   { ops: [{ c: colour, r: radius, p: [x, y, ...] } | { c: colour, at: [x, y] }], eyes: [[x, y, r], [x, y, r]] | null }
// The shape of the body is worked out here with whole cells and without a canvas, so that every browser gets the same body.

import { fillInside, grow, largestPiece } from './mesh.js';

export const SHEET = 200;
export const CRAYONS = ['#2b2a3a', '#e63e3a', '#ff8420', '#ffc71e', '#2fa85a', '#2b7fe0', '#8450cf', '#ff6eab'];
export const PASTELS = ['#e9e7f2', '#ffd3cb', '#ffdcb5', '#fff0b3', '#c8efce', '#c6e2ff', '#e0d0fa', '#ffd9e8'];

/** The hand gives a few corners, the crayon runs smoothly through them. */
export function smoothLine(p) {
  if (p.length < 6) return p;
  const n = p.length / 2, closed = Math.hypot(p[0] - p[2 * n - 2], p[1] - p[2 * n - 1]) < 1, out = [];
  const at = (i, k) => p[2 * (closed ? (i + n - 1) % (n - 1) : Math.min(n - 1, Math.max(0, i))) + k];
  for (let i = 0; i < n - 1; i++) {
    const parts = Math.max(1, Math.min(12, Math.ceil(Math.hypot(at(i + 1, 0) - at(i, 0), at(i + 1, 1) - at(i, 1)) / 3)));
    for (let s = 0; s < parts; s++) {
      const t = s / parts, t2 = t * t, t3 = t2 * t;
      for (let k = 0; k < 2; k++) {
        const a = at(i - 1, k), b = at(i, k), c = at(i + 1, k), d = at(i + 2, k);
        out.push(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3));
      }
    }
  }
  out.push(p[2 * n - 2], p[2 * n - 1]);
  return out;
}

/** The cells touched by crayon. */
export function rasterize(drawing) {
  const W = SHEET, m = new Uint8Array(W * W);
  const dot = (x, y, r) => {
    for (let j = Math.max(0, Math.ceil(y - r)); j <= Math.min(W - 1, y + r); j++) for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(W - 1, x + r); i++) if ((i - x) * (i - x) + (j - y) * (j - y) <= r * r) m[j * W + i] = 1;
  };
  for (const op of drawing.ops) {
    if (!op.p) continue;
    const p = smoothLine(op.p);
    dot(p[0], p[1], op.r);
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], steps = Math.ceil(Math.sqrt(dx * dx + dy * dy));
      for (let s = 1; s <= steps; s++) dot(p[i] + dx * s / steps, p[i + 1] + dy * s / steps, op.r);
    }
  }
  return m;
}

/**
 * The paper body: everything enclosed by the lines, with a margin of white paper around it. Thin drawings get a wider
 * margin, because a leg of nothing but crayon could not carry anybody.
 */
export function cutOut(drawing) {
  const W = SHEET, inside = fillInside(rasterize(drawing), W, W);
  let r = 3, body = largestPiece(fillInside(grow(inside, W, W, r), W, W), W, W);
  for (; r < 9.5; r += 1) {
    let edge = 0, x0 = W, x1 = 0, y0 = W, y1 = 0;
    for (let i = 0; i < W * W; i++) {
      if (!body.mask[i]) continue;
      const x = i % W, y = (i - x) / W;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (!x || !y || x === W - 1 || y === W - 1 || !body.mask[i - 1] || !body.mask[i + 1] || !body.mask[i - W] || !body.mask[i + W]) edge++;
    }
    if (2 * body.size / Math.max(1, edge) >= 0.15 * Math.max(x1 - x0, y1 - y0)) break;
    body = largestPiece(fillInside(grow(inside, W, W, r + 1), W, W), W, W);
  }
  return { inside, mask: body.mask, size: body.size };
}

/** Finds a face: a high place with enough room around it. */
export function findEyes(mask) {
  const W = SHEET, room = new Float32Array(W * W);
  let top = W, bottom = 0;
  for (let i = 0; i < W * W; i++) if (mask[i]) { const y = Math.floor(i / W); top = Math.min(top, y); bottom = Math.max(bottom, y); room[i] = 99; }
  // Distance to the edge, two sweeps.
  const near = (i, j, d) => { if (room[j] + d < room[i]) room[i] = room[j] + d; };
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!room[i]) continue; if (!x || !y || x === W - 1 || y === W - 1) { room[i] = 1; continue; } near(i, i - 1, 1); near(i, i - W, 1); near(i, i - W - 1, 1.41); near(i, i - W + 1, 1.41); }
  for (let y = W - 2; y > 0; y--) for (let x = W - 2; x > 0; x--) { const i = y * W + x; if (!room[i]) continue; near(i, i + 1, 1); near(i, i + W, 1); near(i, i + W + 1, 1.41); near(i, i + W - 1, 1.41); }
  let best = -1, mark = -Infinity;
  const enough = Math.max(13, (bottom - top) * 0.12);
  for (let i = 0; i < W * W; i++) if (mask[i]) { const s = Math.min(room[i], enough) / enough + 0.02 * room[i] / enough - 0.75 * (Math.floor(i / W) - top) / Math.max(1, bottom - top); if (s > mark) { mark = s; best = i; } }
  if (best < 0) return null;
  const x = best % W, y = Math.floor(best / W), r = Math.max(4.5, Math.min(11, room[best] * 0.46));
  return [[x - r * 1.02, y, r], [x + r * 1.02, y, r]];
}

/** Paints the drawing. `scale`: pixels per unit. With `cut`, only the paper body is there and everything else is empty. */
export function paint(ctx, drawing, scale, cut = null) {
  const size = SHEET * scale, make = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c.getContext('2d', { willReadFrequently: true }); };
  const wax = make();
  for (const op of drawing.ops) { if (op.p) line(wax, op, scale); else flood(wax, op, scale); }
  speckle(wax, size);
  ctx.save();
  if (cut) {
    ctx.beginPath();
    for (let i = 0; i < cut.loop.length; i += 2) ctx.lineTo(cut.loop[i] * scale, cut.loop[i + 1] * scale);
    ctx.closePath(); ctx.fillStyle = '#fffdf8'; ctx.fill(); ctx.clip();
    // Whatever was not coloured in gets a light tone of the first crayon.
    const first = drawing.ops.find((o) => o.p), tone = PASTELS[Math.max(0, CRAYONS.indexOf(first ? first.c : CRAYONS[0]))];
    const small = document.createElement('canvas'); small.width = small.height = SHEET;
    const s = small.getContext('2d'), image = s.createImageData(SHEET, SHEET), [r, g, b] = [1, 3, 5].map((k) => parseInt(tone.slice(k, k + 2), 16));
    for (let i = 0; i < cut.inside.length; i++) { image.data[4 * i] = r; image.data[4 * i + 1] = g; image.data[4 * i + 2] = b; image.data[4 * i + 3] = cut.inside[i] ? 255 : 0; }
    s.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(small, 0.5 * scale, 0.5 * scale, size, size);
  }
  ctx.drawImage(wax.canvas, 0, 0);
  ctx.restore();
}
function line(ctx, op, scale) {
  const p = smoothLine(op.p);
  ctx.strokeStyle = ctx.fillStyle = op.c; ctx.lineWidth = 2 * op.r * scale; ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(p[0] * scale, p[1] * scale);
  if (p.length === 2) ctx.lineTo(p[0] * scale + 0.01, p[1] * scale);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * scale, p[i + 1] * scale);
  ctx.stroke();
}
function flood(ctx, op, scale) {
  const W = ctx.canvas.width, image = ctx.getImageData(0, 0, W, W), px = new Uint32Array(image.data.buffer), x = Math.round(op.at[0] * scale), y = Math.round(op.at[1] * scale);
  if (x < 0 || y < 0 || x >= W || y >= W) return;
  const start = y * W + x, a0 = image.data[4 * start + 3] > 128, was = px[start] & 0xf0f0f0f0, seen = new Uint8Array(W * W), stack = [start];
  const same = (i) => !seen[i] && (a0 ? (px[i] & 0xf0f0f0f0) === was : image.data[4 * i + 3] < 200);
  let edge = false;
  const found = [];
  while (stack.length) {
    const i = stack.pop();
    if (seen[i]) continue;
    seen[i] = 1; found.push(i);
    const X = i % W;
    if (X === 0 || X === W - 1 || i < W || i >= W * W - W) { edge = true; if (!a0) break; }
    if (X > 0 && same(i - 1)) stack.push(i - 1); if (X < W - 1 && same(i + 1)) stack.push(i + 1);
    if (i >= W && same(i - W)) stack.push(i - W); if (i < W * W - W && same(i + W)) stack.push(i + W);
  }
  if (edge && !a0) return;                       // an open shape: the colour would run out over the whole sheet
  const layer = document.createElement('canvas'); layer.width = layer.height = W;
  const l = layer.getContext('2d'), out = l.createImageData(W, W), [r, g, b] = [1, 3, 5].map((k) => parseInt(op.c.slice(k, k + 2), 16));
  for (const i of found) { out.data[4 * i] = r; out.data[4 * i + 1] = g; out.data[4 * i + 2] = b; out.data[4 * i + 3] = 255; }
  l.putImageData(out, 0, 0);
  ctx.save();
  if (!a0) ctx.globalCompositeOperation = 'destination-over';
  ctx.lineWidth = 1; for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.drawImage(layer, dx, dy);
  ctx.restore();
}
/** True when a fill at this place would stay inside its lines. */
export function closedAt(drawing, x, y) {
  const m = fillInside(rasterize(drawing), SHEET, SHEET);
  return !!m[Math.round(y) * SHEET + Math.round(x)];
}

let grain = null;
/** Crayon does not cover paper completely. */
function speckle(ctx, size) {
  if (!grain) {
    grain = document.createElement('canvas'); grain.width = grain.height = 256;
    const g = grain.getContext('2d'), im = g.createImageData(256, 256);
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 65536; i++) { const v = rnd(), w = rnd(); im.data[4 * i + 3] = v > 0.8 ? 26 + 80 * w : 14 * w; }
    g.putImageData(im, 0, 0);
  }
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = ctx.createPattern(grain, 'repeat'); ctx.fillRect(0, 0, size, size); ctx.restore();
}

/** Leaves out the points of a line that say nothing. */
export function simplify(p, tolerance = 0.7) {
  const n = p.length / 2;
  if (n < 3) return p.slice();
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(), ex = p[2 * b] - p[2 * a], ey = p[2 * b + 1] - p[2 * a + 1], l = ex * ex + ey * ey;
    let far = tolerance, at = -1;
    for (let i = a + 1; i < b; i++) {
      const x = p[2 * i] - p[2 * a], y = p[2 * i + 1] - p[2 * a + 1], f = l ? Math.min(1, Math.max(0, (x * ex + y * ey) / l)) : 0, d = Math.hypot(x - f * ex, y - f * ey);
      if (d > far) { far = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(Math.round(p[2 * i]), Math.round(p[2 * i + 1]));
  return out;
}

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const LIMIT = 24000;
/** The whole drawing as text for a link. The brain is not in it: whoever opens the link watches it learn. */
export function pack(drawing) {
  const b = [1], byte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  for (const [x, y, r] of drawing.eyes || []) b.push(1, byte(x), byte(y), byte(r * 10));
  for (const op of drawing.ops) {
    const c = Math.max(0, CRAYONS.indexOf(op.c));
    if (op.at) { b.push(2, c, byte(op.at[0]), byte(op.at[1])); continue; }
    const n = Math.min(255, op.p.length / 2);
    b.push(3, c, byte(op.r * 10), n);
    for (let i = 0; i < 2 * n; i++) b.push(byte(op.p[i]));
  }
  let s = '';
  for (let i = 0; i < b.length; i += 3) { const v = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0); for (let k = 0; k < (i + 2 < b.length ? 4 : b.length - i + 1); k++) s += ABC[(v >> (18 - 6 * k)) & 63]; }
  return s;
}
/** The way back. Links come from anywhere, so everything is checked; null means it is not a drawing. */
export function unpack(text) {
  if (typeof text !== 'string' || text.length > LIMIT || !/^[\w-]+$/.test(text)) return null;
  const b = [];
  for (let i = 0; i < text.length; i += 4) { let v = 0; for (let k = 0; k < 4; k++) v = (v << 6) | (i + k < text.length ? ABC.indexOf(text[i + k]) : 0); b.push((v >> 16) & 255, (v >> 8) & 255, v & 255); }
  b.length = Math.floor(text.length * 6 / 8);
  if (b[0] !== 1) return null;
  const ops = [], eyes = [];
  const on = (v) => Math.min(SHEET - 1, v);
  let i = 1;
  while (i < b.length) {
    const kind = b[i++];
    if (kind === 1 && i + 3 <= b.length) { eyes.push([on(b[i]), on(b[i + 1]), Math.max(3, Math.min(16, b[i + 2] / 10))]); i += 3; }
    else if (kind === 2 && i + 3 <= b.length) { ops.push({ c: CRAYONS[b[i] % 8], at: [on(b[i + 1]), on(b[i + 2])] }); i += 3; }
    else if (kind === 3 && i + 3 <= b.length) {
      const n = b[i + 2], p = [];
      if (n < 1 || i + 3 + 2 * n > b.length) return null;
      for (let k = 0; k < 2 * n; k++) p.push(on(b[i + 3 + k]));
      ops.push({ c: CRAYONS[b[i] % 8], r: Math.max(1.5, Math.min(9, b[i + 1] / 10)), p }); i += 3 + 2 * n;
    } else return null;
  }
  return ops.some((o) => o.p) && ops.length <= 400 ? { ops, eyes: eyes.length ? eyes.slice(0, 6) : null } : null;
}
