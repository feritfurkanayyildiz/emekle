// node tools/blind.mjs [names] [attempts]: what the run backwards is worth. The same brain learns once with it and once by
// guessing (evolution strategies: change everything a little at random, keep what helped), from the same number of attempts.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { zoo } from './zoo.mjs';
import { makeLesson, examine, random } from '../src/school.js';
import { makeBrain, makeGym, makeTeacher } from '../src/brain.js';
import { WORLDS } from '../src/worlds.js';

const W = WORLDS.meadow, PAIRS = 15;
if (!isMainThread) {
  const { name, budget, how, seed } = workerData, { body, senses } = zoo(name);
  let brain, attempts = 0, speed;
  if (how === 'backwards') { const l = makeLesson(body, W, 1, { seed, senses, gently: true }); while (!l.done && l.attempts < budget) l.next(); attempts = l.attempts; brain = { ...l.brain, w: l.best.w }; }
  else {
    const rnd = random(seed), gym = makeGym(body, senses, 70), goals = new Array(70).fill(1), sigma = how;
    brain = makeBrain(body, senses, rnd);
    const teacher = makeTeacher(brain, 0.01), home = new Float64Array(brain.w.length), noise = new Float64Array(brain.w.length), sum = new Float64Array(brain.w.length);
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
    while (attempts < budget) {
      home.set(brain.w); sum.fill(0);
      for (let k = 0; k < PAIRS; k++) {
        for (let i = 0; i < noise.length; i++) noise[i] = gauss();
        const score = (f) => { for (let i = 0; i < noise.length; i++) brain.w[i] = home[i] + f * noise[i]; attempts++; return Math.max(-10, gym.attempt({ brain, world: W, land: W.land, goals, pace: W.pace, keep: 4 }).score); };
        const d = score(sigma) - score(-sigma);
        for (let i = 0; i < noise.length; i++) sum[i] += d * noise[i];
      }
      brain.w.set(home); teacher.step(sum);
    }
  }
  const e = examine(body, senses, brain, W, 1, 10);
  parentPort.postMessage({ name, how, attempts, speed: e.speed, up: e.up });
} else {
  const names = (process.argv[2] || 'cat,letter,monster').split(','), budget = +(process.argv[3] || 420);
  const jobs = names.flatMap((name) => ['backwards', 0.02, 0.05, 0.1].map((how) => ({ name, budget, how, seed: 1 }))), rows = [];
  const next = async () => { while (jobs.length) { const job = jobs.shift(); rows.push(await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: job }).once('message', ok).once('error', no))); } };
  await Promise.all(Array.from({ length: 8 }, next));
  for (const n of names) for (const r of rows.filter((q) => q.name === n).sort((a, b) => String(b.how).localeCompare(String(a.how)))) console.log(n.padEnd(8), (r.how === 'backwards' ? r.how : `guessing, steps of ${r.how}`).padEnd(24), String(r.attempts).padStart(5), 'attempts', r.speed.toFixed(2).padStart(6), 'm/s', r.up < 0.3 ? 'fell' : '');
}
