import test from 'node:test';
import assert from 'node:assert/strict';
import { zoo } from '../tools/zoo.mjs';
import { makeLesson, examine } from '../src/school.js';
import { freeze, thaw } from '../src/store.js';
import { FRIENDS } from '../src/friends.js';
import { WORLDS } from '../src/worlds.js';

const W = WORLDS.meadow, brain = (body, senses, w) => ({ w, inputs: senses.inputs, outputs: body.ns, beat: 1.7, strength: 0.28 });

test('the cat learns to walk, and a frozen copy of its brain walks as well', () => {
  const { body, senses } = zoo('cat'), lesson = makeLesson(body, W, 1, { seed: 3, senses, gently: true });
  assert.ok(examine(body, senses, lesson.brain, W, 1).speed < 0.15, 'it should not be able to walk before the lesson');
  while (!lesson.done) lesson.next();
  assert.ok(lesson.best.speed > 0.4 && lesson.best.up > 0.3, `${lesson.best.speed} m/s, worst tilt ${lesson.best.up}`);
  const copy = examine(body, senses, brain(body, senses, thaw(freeze(lesson.best.w))), W, 1);
  assert.ok(copy.speed > 0.35 && copy.up > 0.3, `the copy does ${copy.speed} m/s`);
});

test('a lesson never leaves anybody worse than before', () => {
  const { body, senses } = zoo('star'), w = thaw(FRIENDS.find((f) => f.name === 'star').r), before = examine(body, senses, brain(body, senses, w), W, 1);
  const lesson = makeLesson(body, W, 1, { seed: 1, senses, knows: w, rounds: 3, courses: 1 });
  while (!lesson.done) lesson.next();
  assert.ok(lesson.best.mark >= before.mark);
});

test('the three friends on the page can still walk', () => {
  for (const { name, r } of FRIENDS) {
    const { body, senses } = zoo(name), w = thaw(r);
    assert.equal(w.length, 32 * senses.inputs + 33 * body.ns, `${name}: the brain does not fit, run tools/friends.mjs`);
    const e = examine(body, senses, brain(body, senses, w), W, 1, 12);
    assert.ok(e.speed > 0.6 && e.up > 0.3, `${name}: ${e.speed} m/s, worst tilt ${e.up}`);
  }
});

test('what is not a brain thaws to nothing', () => { for (const bad of ['', 'xx', 'AAAA', '%%%', btoa('hello world')]) assert.equal(thaw(bad), null); });
