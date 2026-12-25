// Lessons: attempt, look back, change the brain a little, again.

import { makeSenses, makeBrain, makeGym, makeTeacher, makeLife, centre, standOn, upright, astray } from './brain.js';
import { TICK } from './physics.js';

export function random(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const ROUNDS = 70;           // a whole course
export const COURSES = 4;           // whoever still stumbles at the end repeats the course, starting from the best brain so far
const LOST = 0.2;                   // below this it is better to forget everything and begin again
const PATIENCE = 40;                // rounds after which a first course that leads nowhere is given up
const SLOW = 0.25, STEP_UP = 0.1;    // a repeated course begins slowly and gets faster whenever the body keeps up
export const ATTEMPTS = 3;          // attempts per round; one of them starts from a standstill
const TICKS = 70;                   // an attempt lasts 1.4 seconds
const RATE = 0.01;
const SHOVE = 0.5;                  // how many of the other attempts begin with a push, so that it learns to catch itself

/** How well a brain does when nobody helps: metres per second towards the goal, worst tilt, distance from the drawing. */
export function examine(body, senses, brain, world, goal, seconds = 7, at = 0) {
  const life = makeLife(body, senses, brain);
  standOn(body, life.x, world.land, at);
  let up = 1, off = 0;
  const ticks = Math.round(seconds / TICK);
  for (let t = 0; t < ticks; t++) {
    life.tick(world, world.land, goal);
    up = Math.min(up, upright(body, senses, life.x)); off += astray(body, senses, life.x) / ticks;
  }
  const speed = goal * (centre(body, life.x) - at) / seconds;
  return { speed, up, off, mark: Number.isFinite(speed) ? Math.min(speed, world.pace) + Math.min(0, up - 0.7) - off : -Infinity };
}

/** The mark that is good enough to end a lesson. */
export const enough = (goal, pace) => (goal ? 0.62 * pace : 0.5);

/** Somebody bumped into it: the same pose with a push to one side and a little spin. */
function shoved(body, senses, from, rnd) {
  const v = from.v.slice(), push = 1.6 * (rnd() - 0.5), spin = 3 * (rnd() - 0.5);
  for (let i = 0; i < body.n; i++) { v[2 * i] += push - spin * senses.from[2 * i + 1]; v[2 * i + 1] += spin * senses.from[2 * i]; }
  return { ...from, v };
}

/** The examination for standing: it is pushed four times and has to come to rest on its feet. */
function examineStanding(body, senses, brain, world) {
  let off = 0, fast = 0, up = 1;
  for (const [push, spin] of [[0.7, 0.8], [-0.7, -0.8], [0.4, -1.2], [-0.4, 1.2]]) {
    const life = makeLife(body, senses, brain);
    standOn(body, life.x, world.land, 0);
    for (let i = 0; i < body.n; i++) { life.v[2 * i] = push - spin * senses.from[2 * i + 1]; life.v[2 * i + 1] = spin * senses.from[2 * i]; }
    for (let t = 0; t < 150; t++) {
      const was = centre(body, life.x);
      life.tick(world, world.land, 0);
      off += astray(body, senses, life.x) / 600;
      if (t >= 75) fast += Math.abs(centre(body, life.x) - was) / TICK / 300;
    }
    up = Math.min(up, upright(body, senses, life.x));
  }
  const mark = 0.8 - 2 * off - 2 * fast + Math.min(0, up - 0.7);
  return { speed: 0, up, off, mark: Number.isFinite(mark) ? mark : -Infinity };
}

/** Teaches a body to walk to one side (goal 1 or -1) or to stand still (goal 0). `knows`: a brain to start from instead of an empty one. `gently`: slowly from the beginning. */
export function makeLesson(body, place, goal, { seed = 1, knows = null, rounds = ROUNDS, courses = COURSES, rate = RATE, pace = place.pace, senses = makeSenses(body), gently = false } = {}) {
  const world = { ...place, pace }, pass = enough(goal, pace);
  const rnd = random(seed), brain = makeBrain(body, senses, rnd);
  if (knows) brain.w.set(knows);
  const gym = makeGym(body, senses, TICKS), size = brain.w.length;
  const grad = new Float64Array(size), sum = new Float64Array(size), goals = new Array(TICKS).fill(goal), pool = [];
  let teacher = makeTeacher(brain, rate), step = 0, now = gently ? Math.min(SLOW, pace) : pace;
  const fresh = () => {
    const x = Float64Array.from(body.rest);
    standOn(body, x, world.land, world.land.heights ? 30 * (rnd() - 0.5) : 0);
    return { x, v: new Float64Array(2 * body.n), act: new Float64Array(body.ns), time: 0 };
  };
  const test = () => (goal ? examine(body, senses, brain, world, goal) : examineStanding(body, senses, brain, world));
  const lesson = {
    body, senses, brain, gym, round: 0, course: 1, attempts: 0, speed: 0, done: false,
    best: { w: brain.w.slice(), mark: -Infinity, speed: 0, up: 1, off: 0 },
    /** One round. Returns the speed of the first attempt, the one that started from a standstill. */
    next() {
      sum.fill(0);
      for (let k = 0; k < ATTEMPTS; k++) {
        let start = k && pool.length ? pool[Math.floor(rnd() * pool.length)] : fresh();
        if (!goal || (k && rnd() < SHOVE)) start = shoved(body, senses, start, rnd);
        grad.fill(0);
        const r = gym.attempt({ brain, world, land: world.land, goals, start, time: start.time, grad, pace: now, keep: 4, still: goal ? 0 : 1 });
        lesson.attempts++;
        if (!k) lesson.speed = r.speed;
        if (!Number.isFinite(r.score)) continue;
        if (upright(body, senses, r.x) > 0.6 && Math.abs(centre(body, r.x)) < 30) {
          if (pool.length > 5) pool.shift();
          pool.push({ x: r.x.slice(), v: r.v.slice(), act: r.act.slice(), time: start.time + TICKS * TICK });
        }
        let norm = 0;
        for (let i = 0; i < size; i++) norm += grad[i] * grad[i];
        norm = Math.sqrt(norm);
        if (norm > 0) { const f = Math.min(1, 1 / norm) / ATTEMPTS; for (let i = 0; i < size; i++) sum[i] += f * grad[i]; }
      }
      teacher.rate = rate * (1 - 0.8 * step / rounds) / Math.sqrt(lesson.course);
      teacher.step(sum);
      lesson.round++; step++;
      if (step % 10 === 0 || step === rounds) {
        const e = test();
        if (e.mark > lesson.best.mark) lesson.best = { w: brain.w.slice(), ...e };
        if (goal && e.speed > 0.8 * now && e.up > 0.6) now = Math.min(pace, now + STEP_UP);
      }
      const last = lesson.course === courses, stuck = goal && !last && !gently && lesson.course === 1 && step >= PATIENCE && lesson.best.mark < LOST;
      if (stuck || step === rounds) {
        if (last || lesson.best.mark >= pass) lesson.done = true;
        else {
          // Falling forward is a quick way to cover some ground, and a body that has found it out never learns to walk.
          // At a slow pace it does not pay.
          const lost = lesson.best.mark < LOST;
          lesson.course++; step = 0; brain.w.set(!lost ? lesson.best.w : knows && lesson.course === 2 ? knows : makeBrain(body, senses, rnd).w); teacher = makeTeacher(brain, rate);
          if (goal) now = Math.min(pace, lost ? SLOW : Math.max(SLOW, lesson.best.speed + STEP_UP));
        }
      }
      return lesson.speed;
    },
  };
  // Nobody leaves a lesson worse than they came.
  if (knows) Object.assign(lesson.best, test());
  return lesson;
}
