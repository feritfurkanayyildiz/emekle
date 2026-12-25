import test from 'node:test';
import assert from 'node:assert/strict';
import { EARTH, flat } from '../src/physics.js';
import { makeBrain, makeGym } from '../src/brain.js';
import { random } from '../src/school.js';
import { zoo } from '../tools/zoo.mjs';

// The heart of the project: the run backwards has to be the true derivative of the run forwards.
for (const [name, land] of [['flat ground', flat], ['bumpy ground', { heights: Float64Array.from({ length: 60 }, (_, i) => 0.05 * Math.sin(i * 1.7)), x0: -3, step: 0.1 }]]) {
  test(`backwards is the derivative of forwards on ${name}`, () => {
    const { body, senses } = zoo('cat'), rnd = random(5), brain = makeBrain(body, senses, rnd), ticks = 12;
    for (let i = 0; i < brain.w.length; i++) brain.w[i] *= 2;
    const gym = makeGym(body, senses, ticks), goals = Array.from({ length: ticks }, (_, t) => (t < 7 ? 1 : -1));
    gym.calm = Infinity;
    const run = (grad) => gym.attempt({ brain, world: EARTH, land, goals, grad, still: 0.7 }).score;
    const grad = new Float64Array(brain.w.length);
    run(grad);
    const dir = Float64Array.from(grad, () => rnd() - 0.5), w0 = Float64Array.from(brain.w);
    for (let round = 0; round < 3; round++) {
      let expected = 0;
      for (let i = 0; i < dir.length; i++) { dir[i] = rnd() - 0.5; expected += dir[i] * grad[i]; }
      const eps = 1e-6, at = (f) => { for (let i = 0; i < dir.length; i++) brain.w[i] = w0[i] + f * dir[i]; return run(null); };
      const measured = (at(eps) - at(-eps)) / (2 * eps);
      assert.ok(Math.abs(measured - expected) < 1e-3 * Math.abs(expected) + 1e-8, `${measured} against ${expected}`);
    }
  });
}
