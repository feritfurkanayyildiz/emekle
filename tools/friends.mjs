// node tools/friends.mjs: teaches the three drawings that come with the page and writes src/friends.js.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFile } from 'node:fs/promises';
import { zoo } from './zoo.mjs';
import { makeLesson, examine } from '../src/school.js';
import { freeze, thaw } from '../src/store.js';
import { WORLDS } from '../src/worlds.js';
if (!isMainThread) {
  // The cat walks, the star runs and the cactus is the one to beat.
  const { name, seed } = workerData, { body } = zoo(name);
  let l, knows = null;
  for (const pace of { cat: [0.8], star: [0.8, 1.3], cactus: [0.8, 1.3, 1.8] }[name]) { l = makeLesson(body, WORLDS.meadow, 1, { seed, pace, knows, ...(knows && { rounds: 50, courses: 1 }) }); while (!l.done) l.next(); knows = l.best.w; }
  const r = freeze(l.best.w), e = examine(body, l.senses, { ...l.brain, w: thaw(r) }, WORLDS.meadow, 1, 20);
  parentPort.postMessage({ name, seed, r, speed: e.speed, up: e.up, off: e.off });
} else {
  const TOP = { cat: 0.85, star: 1.3, cactus: 1.8 };
  const jobs = ['cat', 'star', 'cactus'].flatMap((name) => [1, 2, 3, 4].map((seed) => ({ name, seed }))), all = [];
  const next = async () => { while (jobs.length) { const workerData = jobs.shift(); all.push(await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData }).once('message', ok).once('error', no))); } };
  await Promise.all(Array.from({ length: 8 }, next));
  const best = ['cat', 'star', 'cactus'].map((name) => all.filter((a) => a.name === name && a.up > 0.5).sort((a, b) => (Math.min(b.speed, TOP[name]) - b.off) - (Math.min(a.speed, TOP[name]) - a.off))[0]);
  for (const b of best) console.log(b.name, 'seed', b.seed, b.speed.toFixed(2), 'm/s for 20 s, worst tilt', b.up.toFixed(2));
  await writeFile(new URL('../src/friends.js', import.meta.url), `// Written by tools/friends.mjs: brains of three samples that can already walk to the right.\nexport const FRIENDS = ${JSON.stringify(best.map(({ name, r }) => ({ name, r })))};\n`);
}
