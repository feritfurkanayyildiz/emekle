// A soft body that can also be run backwards.
//
// The body is a net of springs around small triangles. `forward` moves it by one small step and `backward` answers the
// opposite question: if the end of the step had been a little different, which change at its start would have done that?
// `backward` is the exact derivative of `forward`, line by line; test/physics.test.js compares the two.
//
// Lengths are metres, times are seconds. A square metre of body weighs one kilogram.

export const TICK = 1 / 50;         // the brain speaks once per tick; a tick is made of body.sub small steps

const STIFF = 900;                  // springs: resistance to stretching
const DASH = 1.6;                   // springs: resistance to fast stretching
const AREA = 700;                   // triangles: resistance to losing area
const STEADY = 1.6e5;               // no single spring or triangle may tremble faster than the root of this
const DRAG = 0.25;                  // air, per second
const GROUND = 1.6e5;               // push of the ground per metre of depth and kilogram
const SKIN = 0.004;                 // depth over which contact fades in
const THUD = 1.2;                   // how much of a landing the ground swallows in one small step
const SLIP = 0.02;                  // speeds below this count as standing still

/** Worlds differ in three numbers and in the shape of the ground. */
export const EARTH = { g: 9.8, mu: 1.0 };

/** Builds the numbers a simulation needs from points and triangles. */
export function makeBody(points, tris, { stiff = STIFF, dash = DASH } = {}) {
  const n = points.length / 2, nt = tris.length / 3;
  const mass = new Float64Array(n), twice = new Float64Array(nt);
  const edges = new Map();
  for (let t = 0; t < nt; t++) {
    const [i, j, k] = [tris[3 * t], tris[3 * t + 1], tris[3 * t + 2]];
    const D = (points[2 * j] - points[2 * i]) * (points[2 * k + 1] - points[2 * i + 1])
      - (points[2 * j + 1] - points[2 * i + 1]) * (points[2 * k] - points[2 * i]);
    twice[t] = D;
    for (const p of [i, j, k]) mass[p] += Math.abs(D) / 6;
    for (const [a, b] of [[i, j], [j, k], [k, i]]) {
      const key = Math.min(a, b) * n + Math.max(a, b);
      const e = edges.get(key) || { a: Math.min(a, b), b: Math.max(a, b), area: 0, sides: 0 };
      e.area += Math.abs(D) / 2; e.sides++;
      edges.set(key, e);
    }
  }
  const list = [...edges.values()], ns = list.length;
  const body = {
    n, ns, nt, rest: Float64Array.from(points), tris: Int32Array.from(tris), twice, sub: 0, dt: 0, bulk: new Float64Array(nt),
    a: new Int32Array(ns), b: new Int32Array(ns), len: new Float64Array(ns),
    k: new Float64Array(ns), c: new Float64Array(ns), rim: new Uint8Array(n), im: new Float64Array(n), mass, total: 0,
  };
  // Very light points would need smaller steps, so every point weighs at least 0.4 of the average.
  const mean = mass.reduce((s, m) => s + m, 0) / n;
  for (let i = 0; i < n; i++) { mass[i] = Math.max(mass[i], mean * 0.4); body.im[i] = 1 / mass[i]; body.total += mass[i]; }
  list.forEach((e, i) => {
    const L = Math.hypot(points[2 * e.b] - points[2 * e.a], points[2 * e.b + 1] - points[2 * e.a + 1]);
    body.a[i] = e.a; body.b[i] = e.b; body.len[i] = L;
    const w = Math.min(e.area / (L * L), 0.8);     // a long thin triangle must not make its short side a rod
    body.k[i] = Math.min(stiff * w, STEADY / (body.im[e.a] + body.im[e.b])); body.c[i] = dash * w;
    if (e.sides === 1) body.rim[e.a] = body.rim[e.b] = 1;
  });
  for (let t = 0; t < nt; t++) {
    let g = 0;
    for (let q = 0; q < 3; q++) { const a = 2 * tris[3 * t + (q + 1) % 3], b = 2 * tris[3 * t + (q + 2) % 3]; g += body.im[tris[3 * t + q]] * ((points[a] - points[b]) ** 2 + (points[a + 1] - points[b + 1]) ** 2); }
    body.bulk[t] = 0.5 * Math.sign(twice[t]) * Math.min(AREA, STEADY * 2 * Math.abs(twice[t]) / g);
  }
  // Small steps have to be shorter than the fastest tremble of the body, or it shakes itself to pieces.
  body.sub = Math.max(10, Math.ceil(TICK * Math.sqrt(fastest(body)) / 1.15));
  body.dt = TICK / body.sub;
  for (let i = 0; i < ns; i++) body.c[i] = Math.min(body.c[i], 0.1 / (body.dt * (body.im[body.a[i]] + body.im[body.b[i]])));
  return body;
}

/** The square of the highest frequency of the body, found by letting it tremble again and again. */
function fastest(body) {
  const { n, ns, nt, rest: x, a, b, k, im, tris, twice, bulk } = body;
  let p = Float64Array.from({ length: 2 * n }, (_, i) => Math.sin(i * 7.3 + 1)), top = 0;
  for (let round = 0; round < 60; round++) {
    const f = new Float64Array(2 * n);
    for (let e = 0; e < ns; e++) {
      const i = 2 * a[e], j = 2 * b[e], dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], L2 = dx * dx + dy * dy;
      const s = k[e] * ((p[i] - p[j]) * dx + (p[i + 1] - p[j + 1]) * dy) / L2;
      f[i] += s * dx; f[i + 1] += s * dy; f[j] -= s * dx; f[j + 1] -= s * dy;
    }
    for (let t = 0; t < nt; t++) {
      const i = 2 * tris[3 * t], j = 2 * tris[3 * t + 1], l = 2 * tris[3 * t + 2];
      const g = [x[j + 1] - x[l + 1], x[l] - x[j], x[l + 1] - x[i + 1], x[i] - x[l], x[i + 1] - x[j + 1], x[j] - x[i]];
      const s = bulk[t] / twice[t] * (p[i] * g[0] + p[i + 1] * g[1] + p[j] * g[2] + p[j + 1] * g[3] + p[l] * g[4] + p[l + 1] * g[5]);
      f[i] += s * g[0]; f[i + 1] += s * g[1]; f[j] += s * g[2]; f[j + 1] += s * g[3]; f[l] += s * g[4]; f[l + 1] += s * g[5];
    }
    let size = 0;
    for (let i = 0; i < 2 * n; i++) { f[i] *= im[i >> 1]; size = Math.max(size, Math.abs(f[i])); }
    let old = 0;
    for (const q of p) old = Math.max(old, Math.abs(q));
    top = size / old; p = f.map((q) => q / size);
  }
  return top * 1.1;
}

/** Flat ground, or a line of heights `step` metres apart that starts at `x0`. */
export const flat = { heights: null, x0: 0, step: 1 };
export function heightAt(land, x) {
  if (!land.heights) return 0;
  const h = land.heights, u = Math.min(Math.max((x - land.x0) / land.step, 0), h.length - 1.000001), i = Math.floor(u);
  return h[i] + (h[i + 1] - h[i]) * (u - i);
}
function slopeAt(land, x) {
  const h = land.heights, u = Math.min(Math.max((x - land.x0) / land.step, 0), h.length - 1.000001), i = Math.floor(u);
  return (h[i + 1] - h[i]) / land.step;
}

/**
 * One small step, in place. x, v: positions and speeds; act: how much every spring wants to be longer (+) or shorter (-).
 * `free` receives, from place `at` on, the speeds before the ground had its say; the way back needs them.
 */
export function forward(body, world, land, x, v, act, force, free, at = 0) {
  const { n, ns, nt, a, b, len, k, c, im, tris, twice, bulk, dt: DT } = body;
  force.fill(0);
  for (let e = 0; e < ns; e++) {
    const i = 2 * a[e], j = 2 * b[e];
    const dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], L = Math.sqrt(dx * dx + dy * dy) + 1e-12;
    const ux = dx / L, uy = dy / L;
    const s = k[e] * (L - len[e] * (1 + act[e])) + c[e] * ((v[j] - v[i]) * ux + (v[j + 1] - v[i + 1]) * uy);
    force[i] += s * ux; force[i + 1] += s * uy; force[j] -= s * ux; force[j + 1] -= s * uy;
  }
  for (let t = 0; t < nt; t++) {
    const i = 2 * tris[3 * t], j = 2 * tris[3 * t + 1], l = 2 * tris[3 * t + 2];
    const D = (x[j] - x[i]) * (x[l + 1] - x[i + 1]) - (x[j + 1] - x[i + 1]) * (x[l] - x[i]);
    const s = -bulk[t] * (D / twice[t] - 1);
    force[i] += s * (x[j + 1] - x[l + 1]); force[i + 1] += s * (x[l] - x[j]);
    force[j] += s * (x[l + 1] - x[i + 1]); force[j + 1] += s * (x[i] - x[l]);
    force[l] += s * (x[i + 1] - x[j + 1]); force[l + 1] += s * (x[j] - x[i]);
  }
  const keep = 1 - DRAG * DT, fall = world.g * DT, mu = world.mu, bumpy = land.heights !== null;
  for (let p = 0; p < n; p++) {
    const q = 2 * p, X = x[q], Y = x[q + 1];
    let vx = (v[q] + DT * im[p] * force[q]) * keep;
    let vy = (v[q + 1] + DT * im[p] * force[q + 1] - fall) * keep;
    free[at + q] = vx; free[at + q + 1] = vy;
    let h = 0, nx = 0, ny = 1;
    if (bumpy) { const s = slopeAt(land, X); h = heightAt(land, X); ny = 1 / Math.sqrt(1 + s * s); nx = -s * ny; }
    const d = (h - Y) * ny;
    if (d > 0) {
      const soft = d / (d + SKIN), vn = vx * nx + vy * ny, vt = vx * ny - vy * nx;
      let vn1 = vn + DT * GROUND * d * soft;
      if (vn1 < 0) vn1 /= 1 + THUD * soft;
      const r = Math.sqrt(vt * vt + SLIP * SLIP), vt1 = vt * r / (r + mu * (vn1 - vn));
      vx = vn1 * nx + vt1 * ny; vy = vn1 * ny - vt1 * nx;
    }
    v[q] = vx; v[q + 1] = vy;
    x[q] = X + DT * vx; x[q + 1] = Y + DT * vy;
  }
}

/**
 * The same step backwards. gx, gv: how much the goal would gain from a change of positions and speeds after the step;
 * they are turned into the same numbers for before the step. x, v and free are what `forward` saw, recorded from place `at` on,
 * and the orders of the springs start at place `first` of act. ga collects the gain per spring.
 */
export function backward(body, world, land, x, v, act, free, at, first, gx, gv, ga, p) {
  const { n, ns, nt, a, b, len, k, c, im, tris, twice, bulk, dt: DT } = body;
  const keep = 1 - DRAG * DT, mu = world.mu, bumpy = land.heights !== null;
  for (let i = 0; i < n; i++) {
    const q = 2 * i, X = x[at + q], Y = x[at + q + 1];
    let bx = gv[q] + DT * gx[q], by = gv[q + 1] + DT * gx[q + 1];
    let h = 0, nx = 0, ny = 1;
    if (bumpy) { const s = slopeAt(land, X); h = heightAt(land, X); ny = 1 / Math.sqrt(1 + s * s); nx = -s * ny; }
    const d = (h - Y) * ny;
    if (d > 0) {
      const vx = free[at + q], vy = free[at + q + 1];
      const soft = d / (d + SKIN), soft1 = SKIN / ((d + SKIN) * (d + SKIN)), vn = vx * nx + vy * ny, vt = vx * ny - vy * nx;
      const raw = vn + DT * GROUND * d * soft, raw1 = DT * GROUND * (soft + d * soft1);
      let vn1 = raw, byRaw = 1, byD = raw1;
      if (raw < 0) { const w = 1 / (1 + THUD * soft); vn1 = raw * w; byRaw = w; byD = raw1 * w - raw * w * w * THUD * soft1; }
      const r = Math.sqrt(vt * vt + SLIP * SLIP), hold = mu * (vn1 - vn), w = 1 / (r + hold);
      const gn = bx * nx + by * ny, gt = bx * ny - by * nx;
      const byHold = -vt * r * w * w * gt * mu;                      // through the friction limit
      const byT = (r * w + vt * (vt / r) * hold * w * w) * gt;
      const total = gn + byHold;                                     // everything that arrives at vn1
      const toN = total * byRaw - byHold, toD = total * byD;
      bx = toN * nx + byT * ny; by = toN * ny - byT * nx;
      gx[q] -= toD * nx; gx[q + 1] -= toD * ny;
    }
    p[q] = bx * keep * DT * im[i]; p[q + 1] = by * keep * DT * im[i];
    gv[q] = bx * keep; gv[q + 1] = by * keep;
  }
  for (let e = 0; e < ns; e++) {
    const i = 2 * a[e], j = 2 * b[e];
    const I = at + i, J = at + j, dx = x[J] - x[I], dy = x[J + 1] - x[I + 1], L = Math.sqrt(dx * dx + dy * dy) + 1e-12;
    const ux = dx / L, uy = dy / L, wx = v[J] - v[I], wy = v[J + 1] - v[I + 1], wu = wx * ux + wy * uy;
    const s = k[e] * (L - len[e] * (1 + act[first + e])) + c[e] * wu;
    const qx = p[i] - p[j], qy = p[i + 1] - p[j + 1], qu = qx * ux + qy * uy;
    const cl = c[e] / L, sl = s / L;
    const dX = qu * (k[e] * ux + cl * (wx - wu * ux)) + sl * (qx - qu * ux);
    const dY = qu * (k[e] * uy + cl * (wy - wu * uy)) + sl * (qy - qu * uy);
    gx[j] += dX; gx[j + 1] += dY; gx[i] -= dX; gx[i + 1] -= dY;
    const z = qu * c[e];
    gv[j] += z * ux; gv[j + 1] += z * uy; gv[i] -= z * ux; gv[i + 1] -= z * uy;
    ga[e] -= k[e] * len[e] * qu;
  }
  for (let t = 0; t < nt; t++) {
    const i = 2 * tris[3 * t], j = 2 * tris[3 * t + 1], l = 2 * tris[3 * t + 2];
    const xi = x[at + i], yi = x[at + i + 1], xj = x[at + j], yj = x[at + j + 1], xl = x[at + l], yl = x[at + l + 1];
    const D = (xj - xi) * (yl - yi) - (yj - yi) * (xl - xi);
    const s = -bulk[t] * (D / twice[t] - 1);
    const ix = yj - yl, iy = xl - xj, jx = yl - yi, jy = xi - xl, lx = yi - yj, ly = xj - xi;
    const Q = p[i] * ix + p[i + 1] * iy + p[j] * jx + p[j + 1] * jy + p[l] * lx + p[l + 1] * ly;
    const z = -bulk[t] / twice[t] * Q;
    gx[i] += z * ix + s * (p[j + 1] - p[l + 1]); gx[i + 1] += z * iy + s * (p[l] - p[j]);
    gx[j] += z * jx + s * (p[l + 1] - p[i + 1]); gx[j + 1] += z * jy + s * (p[i] - p[l]);
    gx[l] += z * lx + s * (p[i + 1] - p[j + 1]); gx[l + 1] += z * ly + s * (p[j] - p[i]);
  }
}
