// The brain and how it learns.
//
// A small net of 32 cells feels the body, hears a clock and is told where to go. It answers fifty times a second with
// one number per spring: longer or shorter. To learn, an attempt is run forwards, scored, and then run backwards, which
// gives for every connection in the brain the direction in which the score would have been better.

import { forward, backward, TICK, heightAt } from './physics.js';

export const CELLS = 32;
const SENSES = 14;                  // points of the body that can be felt
const CLOCK = 4;                    // two waves, each as sine and cosine
const EASE = 0.25;                  // a spring follows its order gradually

/** Chooses points far apart from each other, so that every limb is felt. */
function spread(points, count) {
  const n = points.length / 2, far = new Float64Array(n).fill(Infinity), out = [];
  let next = 0;
  for (let i = 1; i < n; i++) if (points[2 * i + 1] < points[2 * next + 1]) next = i;
  while (out.length < Math.min(count, n)) {
    out.push(next);
    let best = -1;
    for (let i = 0; i < n; i++) {
      far[i] = Math.min(far[i], Math.hypot(points[2 * i] - points[2 * next], points[2 * i + 1] - points[2 * next + 1]));
      if (best < 0 || far[i] > far[best]) best = i;
    }
    next = best;
  }
  return Int32Array.from(out);
}

/** Everything about a body that the brain needs to know and that does not change while it learns. */
export function makeSenses(body, keepFeel = null) {
  let cx = 0, cy = 0, r = 0;
  for (let i = 0; i < body.n; i++) { cx += body.mass[i] * body.rest[2 * i] / body.total; cy += body.mass[i] * body.rest[2 * i + 1] / body.total; }
  const from = new Float64Array(2 * body.n);
  for (let i = 0; i < body.n; i++) {
    from[2 * i] = body.rest[2 * i] - cx; from[2 * i + 1] = body.rest[2 * i + 1] - cy;
    r += body.mass[i] * (from[2 * i] ** 2 + from[2 * i + 1] ** 2) / body.total;
  }
  // After a cut some points are gone (-1). Their nerves stay silent, so that the brain still fits.
  const feel = keepFeel ? Int32Array.from(keepFeel) : spread(body.rest, SENSES);
  return { feel, from, size: Math.sqrt(r), inputs: CLOCK + 1 + 2 + 4 * feel.length + 1 };
}

export function makeBrain(body, senses, random, beat = 1.7) {
  const I = senses.inputs, w = new Float64Array(CELLS * I + body.ns * (CELLS + 1));
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  for (let i = 0; i < CELLS * I; i++) w[i] = gauss() * 0.9 / Math.sqrt(I / 4);
  for (let i = CELLS * I; i < w.length; i++) w[i] = gauss() * 0.02;
  return { w, inputs: I, outputs: body.ns, beat, strength: 0.28 };
}

function readSenses(body, senses, x, v, time, goal, beat, into) {
  const { mass, total, n } = body, { feel, from, size } = senses;
  let cx = 0, cy = 0, vx = 0, vy = 0;
  for (let i = 0; i < n; i++) { const m = mass[i] / total; cx += m * x[2 * i]; cy += m * x[2 * i + 1]; vx += m * v[2 * i]; vy += m * v[2 * i + 1]; }
  const p = 2 * Math.PI * beat * time;
  into[0] = Math.sin(p); into[1] = Math.cos(p); into[2] = Math.sin(2 * p); into[3] = Math.cos(2 * p);
  into[4] = goal; into[5] = 0.3 * vx; into[6] = 0.3 * vy;
  let o = CLOCK + 3;
  for (const f of feel) {
    if (f < 0) { into[o++] = 0; into[o++] = 0; into[o++] = 0; into[o++] = 0; continue; }
    into[o++] = 2 * (x[2 * f] - cx - from[2 * f]) / size; into[o++] = 2 * (x[2 * f + 1] - cy - from[2 * f + 1]) / size;
    into[o++] = 0.2 * (v[2 * f] - vx); into[o++] = 0.2 * (v[2 * f + 1] - vy);
  }
  into[o] = 1;
}

function think(brain, input, cells, order) {
  const { w, inputs, outputs } = brain;
  let o = 0;
  for (let c = 0; c < CELLS; c++) { let s = 0; for (let i = 0; i < inputs; i++) s += w[o++] * input[i]; cells[c] = Math.tanh(s); }
  for (let e = 0; e < outputs; e++) { let s = 0; for (let c = 0; c < CELLS; c++) s += w[o++] * cells[c]; order[e] = Math.tanh(s + w[o++]); }
}

/** A living body: `tick` moves it by a fiftieth of a second. */
export function makeLife(body, senses, brain) {
  const N = 2 * body.n, SUB = body.sub;
  const life = {
    body, senses, brain, x: Float64Array.from(body.rest), v: new Float64Array(N), act: new Float64Array(body.ns), time: 0, awake: true,
    input: new Float64Array(senses.inputs), cells: new Float64Array(CELLS), order: new Float64Array(body.ns),
    force: new Float64Array(N), free: new Float64Array(N),
    tick(world, land, goal, push) {
      if (this.awake) { readSenses(body, senses, this.x, this.v, this.time, goal, this.brain.beat, this.input); think(this.brain, this.input, this.cells, this.order); }
      else this.order.fill(0);
      for (let e = 0; e < body.ns; e++) this.act[e] += EASE * (this.brain.strength * this.order[e] - this.act[e]);
      for (let s = 0; s < SUB; s++) { if (push) push(this); forward(body, world, land, this.x, this.v, this.act, this.force, this.free); }
      this.time += TICK;
    },
  };
  return life;
}

/**
 * Turns wishes (1, -1 or 0) into orders. Walking was learned from a standstill, so before a change of direction the
 * brain for standing (brains[0]) catches the body first, and the clock in its head starts again with the first step.
 */
export function orders() {
  let going = 0, wait = 0;
  return (want, life, brains) => {
    if (want !== going) { wait = going || life.time === 0 ? 1.6 : 0.01; going = want; }
    if (wait > 0) {
      wait -= TICK;
      if (wait < 1.2 && calm(life)) wait = 0;
      if (wait <= 0 && going) { life.time = 0; life.brain.w = brains[going]; return going; }
    }
    if (going && wait <= 0) { life.brain.w = brains[going]; return going; }
    life.brain.w = brains[0]; return 0;
  };
}
/** Upright, in shape and hardly moving. */
function calm({ body, senses, x, v }) {
  let vx = 0;
  for (let i = 0; i < body.n; i++) vx += body.mass[i] * v[2 * i] / body.total;
  return Math.abs(vx) < 0.12 && astray(body, senses, x) < 0.05;
}

export const centre = (body, x) => { let c = 0; for (let i = 0; i < body.n; i++) c += body.mass[i] * x[2 * i]; return c / body.total; };

/** How far the body has turned over: 1 is upright, -1 is upside down. */
export function upright(body, senses, x) {
  let c = 0, s = 0;
  const { from } = senses;
  for (let i = 0; i < body.n; i++) {
    c += body.mass[i] * (from[2 * i] * x[2 * i] + from[2 * i + 1] * x[2 * i + 1]);
    s += body.mass[i] * (from[2 * i] * x[2 * i + 1] - from[2 * i + 1] * x[2 * i]);
  }
  return c / Math.hypot(c, s);
}

/** How little the body looks like its drawing: 0 is exactly like it, about 4 is upside down. */
export function astray(body, senses, x) {
  const { from, size } = senses, { mass, total, n } = body;
  let cx = 0, cy = 0, s = 0;
  for (let i = 0; i < n; i++) { cx += mass[i] * x[2 * i]; cy += mass[i] * x[2 * i + 1]; }
  cx /= total; cy /= total;
  for (let i = 0; i < n; i++) s += mass[i] * ((x[2 * i] - cx - from[2 * i]) ** 2 + (x[2 * i + 1] - cy - from[2 * i + 1]) ** 2);
  return s / (total * size * size);
}

/** Moves a pose so that its lowest point touches the ground. */
export function standOn(body, x, land, at) {
  const c = centre(body, x);
  let lift = -Infinity;
  for (let i = 0; i < body.n; i++) { x[2 * i] += at - c; lift = Math.max(lift, heightAt(land, x[2 * i]) - x[2 * i + 1]); }
  for (let i = 0; i < body.n; i++) x[2 * i + 1] += lift + 0.002;
}

/**
 * A place to practise. `attempt` runs `ticks` ticks from a start and returns the score; with `grad` it also runs back
 * and adds to `grad` how much every connection of the brain mattered.
 */
export function makeGym(body, senses, ticks) {
  const N = 2 * body.n, SUB = body.sub, E = body.ns, I = senses.inputs, steps = ticks * SUB;
  const xs = new Float64Array(N * (steps + 1)), vs = new Float64Array(N * (steps + 1)), frees = new Float64Array(N * steps);
  const acts = new Float64Array(E * (ticks + 1)), inputs = new Float64Array(I * ticks), cells = new Float64Array(CELLS * ticks), orders = new Float64Array(E * ticks);
  const force = new Float64Array(N), gx = new Float64Array(N), gv = new Float64Array(N), gp = new Float64Array(N), ga = new Float64Array(E), gi = new Float64Array(I), gc = new Float64Array(CELLS), gt = new Float64Array(E);
  const CALM = 12 / Math.sqrt(body.n);        // see `back`
  const rises = new Float64Array(ticks), slides = new Float64Array(ticks), blame = new Float64Array(ticks), gains = new Float64Array(E * ticks);      // for the picture: how strongly each moment decided the result
  const x = new Float64Array(N), v = new Float64Array(N), act = new Float64Array(E);

  function attempt({ brain, world, land, goals, start, time = 0, grad = null, pace = 0.8, keep = 1, bounce = 0.1, still = 0, effort = 0.03 }) {
    if (start) { x.set(start.x); v.set(start.v); act.set(start.act); } else { x.set(body.rest); standOn(body, x, land, 0); v.fill(0); act.fill(0); }
    xs.set(x, 0); vs.set(v, 0); acts.set(act, 0);
    const { mass, total } = body, k = brain.strength;
    let gone = 0, up = 0, work = 0, hop = 0, drift = 0, was = centre(body, x);
    const first = was;
    for (let t = 0; t < ticks; t++) {
      const input = inputs.subarray(I * t, I * t + I), cell = cells.subarray(CELLS * t, CELLS * t + CELLS), order = orders.subarray(E * t, E * t + E);
      readSenses(body, senses, x, v, time + t * TICK, goals[t], brain.beat, input);
      think(brain, input, cell, order);
      for (let e = 0; e < E; e++) { act[e] += EASE * (k * order[e] - act[e]); work += order[e] * order[e]; }
      acts.set(act, E * (t + 1));
      for (let s = 0; s < SUB; s++) {
        const q = t * SUB + s;
        forward(body, world, land, x, v, act, force, frees, N * q);
        xs.set(x, N * (q + 1)); vs.set(v, N * (q + 1));
      }
      const c = centre(body, x);
      gone += goals[t] * (c - was); was = c;
      up += astray(body, senses, x);
      let rise = 0, slide = 0;
      for (let i = 0; i < body.n; i++) { slide += mass[i] / total * v[2 * i]; rise += mass[i] / total * v[2 * i + 1]; }
      rises[t] = rise; hop += rise * rise; slides[t] = slide; drift += slide * slide;
    }
    // The faster the better, but only up to the pace; from there on it is better to be calm.
    const T = ticks * TICK, speed = gone / T, short = Math.max(-1, Math.min(1, 2 * (pace - speed) / pace));
    const reached = short === 1 ? speed : short === -1 ? pace * 1.5 - speed : pace * 0.75 - (speed - pace) ** 2 / pace;
    const score = reached - keep * up / ticks - bounce * hop / ticks - still * drift / ticks - effort * work / (ticks * E);
    if (!Number.isFinite(score)) return { score: -Infinity, speed: 0, moved: 0, x, v, act };
    if (grad) back.call(this, brain, world, land, goals, grad, { short, keep, bounce, still, effort, T });
    return { score, speed, moved: was - first, x, v, act };
  }

  function back(brain, world, land, goals, grad, { short, keep, bounce, still, effort, T }) {
    const { mass, total, n } = body, { from, feel, size } = senses, { w } = brain, k = brain.strength, H = CELLS * I;
    gx.fill(0); gv.fill(0); gt.fill(0);                       // gt: gain per spring order that is already on its way
    for (let t = ticks - 1; t >= 0; t--) {
      // What the score says about the pose at the end of this tick.
      const end = xs.subarray(N * (t + 1) * SUB, N * (t + 1) * SUB + N), next = t + 1 < ticks ? goals[t + 1] : 0, pull = short * (goals[t] - next) / T, press = -2 * bounce * rises[t] / (ticks * total), brake = -2 * still * slides[t] / (ticks * total);
      let cx = 0, cy = 0;
      for (let i = 0; i < n; i++) { cx += mass[i] / total * end[2 * i]; cy += mass[i] / total * end[2 * i + 1]; }
      const shape = -2 * keep / (ticks * total * size * size);
      for (let i = 0; i < n; i++) {
        gx[2 * i] += mass[i] * (pull / total + shape * (end[2 * i] - cx - from[2 * i]));
        gx[2 * i + 1] += mass[i] * shape * (end[2 * i + 1] - cy - from[2 * i + 1]);
        gv[2 * i] += mass[i] * brake; gv[2 * i + 1] += mass[i] * press;
      }
      ga.fill(0);
      for (let q = (t + 1) * SUB - 1; q >= t * SUB; q--) {
backward(body, world, land, xs, vs, acts, frees, N * q, E * (t + 1), gx, gv, ga, gp);
      }
      // A body that bounces is chaotic: far enough back, a touch decides everything and says nothing. So the message
      // from the future may get louder on its way, but only up to a limit.
      let loud = 0;
      for (let i = 0; i < N; i++) loud += gx[i] * gx[i] * 0.01 + gv[i] * gv[i];
      loud = Math.sqrt(loud) * T;
      if (loud > this.calm) { const f = this.calm / loud; for (let i = 0; i < N; i++) { gx[i] *= f; gv[i] *= f; } for (let e = 0; e < E; e++) { ga[e] *= f; gt[e] *= f; } }
      // Back through the brain.
      const input = inputs.subarray(I * t, I * t + I), cell = cells.subarray(CELLS * t, CELLS * t + CELLS), order = orders.subarray(E * t, E * t + E);
      gc.fill(0); gi.fill(0);
      let o = H, sum = 0;
      for (let e = 0; e < E; e++) {
        gt[e] += ga[e]; sum += Math.abs(gt[e]); gains[E * t + e] = gt[e];
        const z = (gt[e] * EASE * k - 2 * effort * order[e] / (ticks * E)) * (1 - order[e] * order[e]);
        gt[e] *= 1 - EASE;
        for (let j = 0; j < CELLS; j++) { grad[o] += z * cell[j]; gc[j] += z * w[o]; o++; }
        grad[o++] += z;
      }
      blame[t] = sum;
      o = 0;
      for (let j = 0; j < CELLS; j++) {
        const z = gc[j] * (1 - cell[j] * cell[j]);
        for (let i = 0; i < I; i++) { grad[o] += z * input[i]; gi[i] += z * w[o]; o++; }
      }
      // Back through the senses: feeling and speed of the points, relative to the whole.
      let sx = 0, sy = 0, tx = 0.3 * gi[5], ty = 0.3 * gi[6];
      o = CLOCK + 3;
      for (const f of feel) {
        if (f < 0) { o += 4; continue; }
        const px = 2 * gi[o++] / size, py = 2 * gi[o++] / size, qx = 0.2 * gi[o++], qy = 0.2 * gi[o++];
        gx[2 * f] += px; gx[2 * f + 1] += py; gv[2 * f] += qx; gv[2 * f + 1] += qy;
        sx -= px; sy -= py; tx -= qx; ty -= qy;
      }
      for (let i = 0; i < n; i++) { const m = mass[i] / total; gx[2 * i] += m * sx; gx[2 * i + 1] += m * sy; gv[2 * i] += m * tx; gv[2 * i + 1] += m * ty; }
    }
  }
  return { attempt, calm: CALM, xs, vs, orders, blame, gains, ticks, steps };
}

/** Adam: steps of similar size for every connection, however loud or quiet its gain is. */
export function makeTeacher(brain, rate = 0.01) {
  const m = new Float64Array(brain.w.length), s = new Float64Array(brain.w.length);
  let t = 0;
  return {
    rate,
    step(grad, limit = 1) {
      let norm = 0;
      for (const g of grad) norm += g * g;
      norm = Math.sqrt(norm);
      if (!Number.isFinite(norm) || norm === 0) return norm;
      const f = Math.min(1, limit / norm); t++;
      const c1 = 1 - 0.9 ** t, c2 = 1 - 0.99 ** t;
      for (let i = 0; i < grad.length; i++) {
        const g = grad[i] * f;
        m[i] += 0.1 * (g - m[i]); s[i] += 0.01 * (g * g - s[i]);
        brain.w[i] += this.rate * (m[i] / c1) / (Math.sqrt(s[i] / c2) + 1e-8);
      }
      return norm;
    },
  };
}
