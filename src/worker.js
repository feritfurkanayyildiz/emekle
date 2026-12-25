// One teacher in the background. Teaches one body to walk to one side and sends the brain after every round.

import { makeBody } from './physics.js';
import { makeSenses } from './brain.js';
import { makeLesson } from './school.js';
import { WORLDS } from './worlds.js';

const rest = (ms) => new Promise((ok) => setTimeout(ok, ms));

onmessage = async ({ data }) => {
  const { points, tris, feel, world, goal, seed, knows, rounds, courses, pace, gently, calm } = data;
  const body = makeBody(points, tris), senses = makeSenses(body, feel);
  const lesson = makeLesson(body, WORLDS[world], goal, { seed, knows, rounds, courses, pace, gently, senses });
  const say = (extra) => {
    const w = Float32Array.from(extra.done ? lesson.best.w : lesson.brain.w);
    postMessage({ goal, w, round: lesson.round, rounds: lesson.rounds * lesson.course, attempts: lesson.attempts, speed: lesson.speed, best: lesson.best.speed, ...extra }, [w.buffer]);
  };
  while (!lesson.done) {
    const t = performance.now();
    lesson.next();
    say({ done: lesson.done, mark: lesson.best.mark });
    // The first rounds change the most. They are given time, so that there is something to see.
    const slow = calm * Math.max(0, 1 - lesson.round / 20);
    await rest(Math.max(0, slow - (performance.now() - t)));
  }
};
