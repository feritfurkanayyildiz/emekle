// From a drawing to a net of triangles.
//
// A drawing arrives as a mask: a grid of cells that are inside (1) or outside (0). The outline is traced, points are
// spread along it and inside it, and the points are joined to triangles.

const idx = (w, x, y) => y * w + x;

/** Cells that can be reached from the border without crossing the drawing are outside. Everything else is body. */
export function fillInside(mask, w, h) {
  const out = new Uint8Array(w * h), stack = [];
  const visit = (x, y) => { if (x >= 0 && y >= 0 && x < w && y < h && !mask[idx(w, x, y)] && !out[idx(w, x, y)]) { out[idx(w, x, y)] = 1; stack.push(x, y); } };
  for (let x = 0; x < w; x++) { visit(x, 0); visit(x, h - 1); }
  for (let y = 0; y < h; y++) { visit(0, y); visit(w - 1, y); }
  while (stack.length) { const y = stack.pop(), x = stack.pop(); visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1); }
  return out.map((o) => 1 - o);
}

/** Makes everything `r` cells thicker (r > 0) or thinner (r < 0), with round corners. */
export function grow(mask, w, h, r) {
  const want = r > 0 ? 1 : 0, R = Math.abs(r), out = Uint8Array.from(mask), reach = Math.ceil(R), disc = [];
  for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) if (x * x + y * y <= R * R) disc.push(x, y);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (mask[idx(w, x, y)] !== want) continue;
    // Only cells at an edge can change their surroundings.
    if (x > 0 && y > 0 && x < w - 1 && y < h - 1 && mask[idx(w, x - 1, y)] === want && mask[idx(w, x + 1, y)] === want
      && mask[idx(w, x, y - 1)] === want && mask[idx(w, x, y + 1)] === want) continue;
    for (let i = 0; i < disc.length; i += 2) {
      const X = x + disc[i], Y = y + disc[i + 1];
      if (X >= 0 && Y >= 0 && X < w && Y < h) out[idx(w, X, Y)] = want;
    }
  }
  return out;
}

/** The largest connected piece of the mask. */
export function largestPiece(mask, w, h) {
  const label = new Int32Array(w * h);
  let best = 0, bestSize = 0, count = 0;
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || label[s]) continue;
    count++; label[s] = count;
    let size = 0;
    const stack = [s];
    while (stack.length) {
      const c = stack.pop(), x = c % w, y = (c - x) / w; size++;
      if (x > 0 && mask[c - 1] && !label[c - 1]) { label[c - 1] = count; stack.push(c - 1); }
      if (x < w - 1 && mask[c + 1] && !label[c + 1]) { label[c + 1] = count; stack.push(c + 1); }
      if (y > 0 && mask[c - w] && !label[c - w]) { label[c - w] = count; stack.push(c - w); }
      if (y < h - 1 && mask[c + w] && !label[c + w]) { label[c + w] = count; stack.push(c + w); }
    }
    if (size > bestSize) { bestSize = size; best = count; }
  }
  return { mask: label.map((l) => (l === best && best ? 1 : 0)), size: bestSize };
}

/** Walks around the piece along the edges between cells, body on the left hand side. Returns [x0, y0, x1, y1, ...]. */
export function traceOutline(mask, w, h) {
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? mask[idx(w, x, y)] : 0);
  let sx = -1, sy = -1;
  for (let i = 0; i < w * h && sx < 0; i++) if (mask[i]) { sx = i % w; sy = (i - sx) / w; }
  if (sx < 0) return [];
  // Directions: 0 right, 1 down, 2 left, 3 up. The body lies to the right of the walker (y points down).
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const ahead = (x, y, d, side) => { // the cell in front of the walker, on the right (side 1) or on the left (0)
    if (d === 0) return at(x, side ? y : y - 1);
    if (d === 1) return at(side ? x - 1 : x, y);
    if (d === 2) return at(x - 1, side ? y - 1 : y);
    return at(side ? x : x - 1, y - 1);
  };
  const pts = [];
  let x = sx, y = sy, d = 0;
  do {
    pts.push(x, y);
    x += DX[d]; y += DY[d];
    if (!ahead(x, y, d, 1)) d = (d + 1) % 4; else if (ahead(x, y, d, 0)) d = (d + 3) % 4;
  } while (x !== sx || y !== sy || d !== 0);
  return pts;
}

/** Rounds the stairs of a traced outline off. */
export function smoothLoop(pts, times) {
  let p = Float64Array.from(pts);
  const n = p.length / 2;
  for (let t = 0; t < times; t++) {
    const q = new Float64Array(p.length);
    for (let i = 0; i < n; i++) {
      const a = 2 * ((i + n - 1) % n), b = 2 * ((i + 1) % n);
      q[2 * i] = 0.5 * p[2 * i] + 0.25 * (p[a] + p[b]); q[2 * i + 1] = 0.5 * p[2 * i + 1] + 0.25 * (p[a + 1] + p[b + 1]);
    }
    p = q;
  }
  return p;
}

/** Points at equal distances along a closed line. */
export function resample(loop, spacing) {
  const n = loop.length / 2, at = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    at[i + 1] = at[i] + Math.hypot(loop[2 * j] - loop[2 * i], loop[2 * j + 1] - loop[2 * i + 1]);
  }
  const count = Math.max(6, Math.round(at[n] / spacing)), out = new Float64Array(2 * count);
  for (let c = 0, i = 0; c < count; c++) {
    const s = at[n] * c / count;
    while (at[i + 1] < s) i++;
    const j = (i + 1) % n, f = (s - at[i]) / Math.max(1e-9, at[i + 1] - at[i]);
    out[2 * c] = loop[2 * i] + f * (loop[2 * j] - loop[2 * i]); out[2 * c + 1] = loop[2 * i + 1] + f * (loop[2 * j + 1] - loop[2 * i + 1]);
  }
  return out;
}

/** Bowyer and Watson: adds the points one by one and repairs the triangles whose circle contains the new one. */
export function delaunay(p) {
  const n = p.length / 2;
  let lo = Infinity, hi = -Infinity;
  for (const c of p) { lo = Math.min(lo, c); hi = Math.max(hi, c); }
  const mid = (lo + hi) / 2, R = (hi - lo + 1) * 20;
  const P = [...p, mid - R, mid - R, mid + R, mid - R, mid, mid + R];
  const circle = (a, b, c) => {
    const ax = P[2 * a], ay = P[2 * a + 1], bx = P[2 * b] - ax, by = P[2 * b + 1] - ay, cx = P[2 * c] - ax, cy = P[2 * c + 1] - ay;
    const D = 2 * (bx * cy - by * cx), B = bx * bx + by * by, C = cx * cx + cy * cy;
    const ux = (cy * B - by * C) / D, uy = (bx * C - cx * B) / D;
    return { a, b, c, x: ax + ux, y: ay + uy, r: ux * ux + uy * uy };
  };
  let tris = [circle(n, n + 1, n + 2)];
  for (let i = 0; i < n; i++) {
    const x = P[2 * i], y = P[2 * i + 1], keep = [], hole = new Map();
    for (const t of tris) {
      if ((x - t.x) ** 2 + (y - t.y) ** 2 >= t.r * (1 - 1e-12)) { keep.push(t); continue; }
      for (const [a, b] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) {
        const back = `${b},${a}`;
        if (hole.has(back)) hole.delete(back); else hole.set(`${a},${b}`, [a, b]);
      }
    }
    for (const [a, b] of hole.values()) keep.push(circle(a, b, i));
    tris = keep;
  }
  return tris.filter((t) => t.a < n && t.b < n && t.c < n).map((t) => [t.a, t.b, t.c]);
}

const inLoop = (loop, x, y) => {
  let inside = false;
  for (let i = 0, j = loop.length - 2; i < loop.length; j = i, i += 2) {
    if ((loop[i + 1] > y) !== (loop[j + 1] > y) && x < (loop[j] - loop[i]) * (y - loop[i + 1]) / (loop[j + 1] - loop[i + 1]) + loop[i]) inside = !inside;
  }
  return inside;
};
const toLoop = (loop, x, y) => {
  let best = Infinity;
  for (let i = 0, j = loop.length - 2; i < loop.length; j = i, i += 2) {
    const ex = loop[i] - loop[j], ey = loop[i + 1] - loop[j + 1], f = Math.min(1, Math.max(0, ((x - loop[j]) * ex + (y - loop[j + 1]) * ey) / (ex * ex + ey * ey + 1e-12)));
    best = Math.min(best, Math.hypot(x - loop[j] - f * ex, y - loop[j + 1] - f * ey));
  }
  return best;
};

/** Moves the nearest point of the rim onto every sharp corner of the outline. Without this, thin limbs lose their roots. */
function snapCorners(rim, loop, spacing) {
  const n = loop.length / 2, turn = new Float64Array(n), W = 5, taken = new Set();
  for (let i = 0; i < n; i++) {
    const a = 2 * ((i + n - W) % n), b = 2 * i, c = 2 * ((i + W) % n);
    const ux = loop[b] - loop[a], uy = loop[b + 1] - loop[a + 1], vx = loop[c] - loop[b], vy = loop[c + 1] - loop[b + 1];
    turn[i] = Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  }
  for (let i = 0; i < n; i++) {
    if (turn[i] < 0.75) continue;
    let top = true;
    for (let k = -W; k <= W && top; k++) if (turn[(i + k + n) % n] > turn[i] || (k < 0 && turn[(i + k + n) % n] === turn[i])) top = false;
    if (!top) continue;
    let best = -1, off = spacing * 0.75;
    for (let r = 0; r < rim.length / 2; r++) { const d = Math.hypot(rim[2 * r] - loop[2 * i], rim[2 * r + 1] - loop[2 * i + 1]); if (d < off && !taken.has(r)) { off = d; best = r; } }
    if (best >= 0) { taken.add(best); rim[2 * best] = loop[2 * i]; rim[2 * best + 1] = loop[2 * i + 1]; }
  }
  return rim;
}

/** Triangles for an outline with points about `spacing` apart. */
function netFor(loop, spacing) {
  const rim = snapCorners(resample(loop, spacing), loop, spacing), pts = [...rim];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < loop.length; i += 2) { x0 = Math.min(x0, loop[i]); x1 = Math.max(x1, loop[i]); y0 = Math.min(y0, loop[i + 1]); y1 = Math.max(y1, loop[i + 1]); }
  const row = spacing * 0.9;
  for (let r = 0, y = y0 + row / 2; y < y1; y += row, r++) {
    for (let x = x0 + (r % 2 ? 0.25 : 0.75) * spacing; x < x1; x += spacing) if (inLoop(loop, x, y) && toLoop(rim, x, y) > 0.62 * spacing) pts.push(x, y);
  }
  const reach = spacing * 0.25;
  const inside = (x, y) => inLoop(loop, x, y) || toLoop(loop, x, y) < reach;
  let tris = delaunay(pts).filter(([a, b, c]) => {
    const [ax, ay, bx, by, cx, cy] = [pts[2 * a], pts[2 * a + 1], pts[2 * b], pts[2 * b + 1], pts[2 * c], pts[2 * c + 1]];
    if (!inLoop(loop, (ax + bx + cx) / 3, (ay + by + cy) / 3)) return false;
    if (!inside((ax + bx) / 2, (ay + by) / 2) || !inside((bx + cx) / 2, (by + cy) / 2) || !inside((cx + ax) / 2, (cy + ay) / 2)) return false;
    // Slivers carry nothing and only disturb the springs.
    const area = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2, longest = Math.max((bx - ax) ** 2 + (by - ay) ** 2, (cx - bx) ** 2 + (cy - by) ** 2, (ax - cx) ** 2 + (ay - cy) ** 2);
    return area > 0.06 * longest;
  });
  tris = keepJoined(tris);
  const used = new Map(), points = [];
  const out = tris.map((t) => t.map((p) => { if (!used.has(p)) { used.set(p, points.length / 2); points.push(pts[2 * p], pts[2 * p + 1]); } return used.get(p); }));
  return { points, tris: out };
}

/** The largest group of triangles that hang together by whole edges. */
export function keepJoined(tris) {
  const byEdge = new Map(), group = new Int32Array(tris.length).fill(-1);
  const key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  tris.forEach(([a, b, c], t) => { for (const e of [key(a, b), key(b, c), key(c, a)]) { if (!byEdge.has(e)) byEdge.set(e, []); byEdge.get(e).push(t); } });
  let best = -1, size = 0, g = 0;
  for (let s = 0; s < tris.length; s++) {
    if (group[s] >= 0) continue;
    let count = 0;
    const stack = [s]; group[s] = g;
    while (stack.length) {
      const [a, b, c] = tris[stack.pop()]; count++;
      for (const e of [key(a, b), key(b, c), key(c, a)]) for (const o of byEdge.get(e)) if (group[o] < 0) { group[o] = g; stack.push(o); }
    }
    if (count > size) { size = count; best = g; }
    g++;
  }
  return tris.filter((_, t) => group[t] === best);
}

/**
 * The whole way: mask -> net with about `target` points. The result is in cells of the mask, y pointing down.
 * Returns null when there is too little drawing to make a body from.
 */
export function netFromMask(mask, w, h, target = 80) {
  const piece = largestPiece(mask, w, h);
  if (piece.size < 60) return null;
  const loop = smoothLoop(traceOutline(piece.mask, w, h), 4);
  let round = 0;
  for (let i = 0; i < loop.length; i += 2) { const j = (i + 2) % loop.length; round += Math.hypot(loop[j] - loop[i], loop[j + 1] - loop[i + 1]); }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < loop.length; i += 2) { x0 = Math.min(x0, loop[i]); x1 = Math.max(x1, loop[i]); y0 = Math.min(y0, loop[i + 1]); y1 = Math.max(y1, loop[i + 1]); }
  const least = 0.062 * Math.max(x1 - x0, y1 - y0);      // finer nets need shorter steps, and thin bodies need no more points
  let spacing = Math.max(least, (round + Math.sqrt(round * round + 4 * target * 1.1 * piece.size)) / (2 * target)), net = null;
  for (let tries = 0; tries < 9; tries++) {
    net = netFor(loop, spacing);
    const n = net.points.length / 2;
    if (n < target * 1.12 && (n > target * 0.88 || spacing <= least)) break;
    spacing = Math.max(least, spacing * Math.min(1.35, Math.max(0.75, Math.sqrt(Math.max(n, 4) / target))));
  }
  return net.tris.length >= 4 ? { ...net, loop, size: piece.size, spacing } : null;
}
