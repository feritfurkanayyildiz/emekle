<h1 align="center"><img src="docs/logo.svg" alt="Emekle" width="340"></h1>

<p align="center"><b>Draw something. It gets up from the paper and learns to walk while you watch.</b></p>

<h3 align="center"><a href="https://emekle.feritfurkanayyildiz.workers.dev/">▶ Try it in your browser</a></h3>

<p align="center"><img src="docs/emekle.webp" alt="A purple creature is drawn, gets up, stumbles, falls, is lifted by strings and learns to walk" width="100%"></p>

This was recorded from the page, at its real speed. Nobody animated that creature, and nobody told it what a leg is.
Eight seconds after its first attempt it could walk.

*Emekle* is Turkish and means two things at once: "crawl!" and "with effort". The page speaks Turkish and English.

## Try it

Open **[emekle.feritfurkanayyildiz.workers.dev](https://emekle.feritfurkanayyildiz.workers.dev/)**. There is nothing to install and no account, and
your drawings stay on your device. The browser needs WebGL 2.

The whole page is one file of about 230 KB without any library. To keep it and use it offline, open
[`dist/index.html`](dist/index.html) here on GitHub and press **Download raw file** at the top right.

- **Draw** a body with the crayons, or take one of the samples, and press **Bring it to life**.
- **Touch the ground** and it comes. **Pick it up** and throw it.
- **Teach it to run.**
- **Copy the link.** The drawing travels inside the address, and whoever opens it watches it learn from the beginning.
  Copy it from the online page: the link of a downloaded file only works on your own computer.

### Cut off a leg

<p align="center"><img src="docs/scissors.webp" alt="Scissors cut off a leg. The creature hobbles, practises and walks on without it" width="100%"></p>

It keeps what it knew about the rest of its body and finds a new way to walk with what is left. You can glue the leg back
on.

### Send it somewhere else

| Hills | Ice | Moon |
|:-:|:-:|:-:|
| ![A cactus hops over purple hills](docs/hills.webp) | ![A cat walks on ice](docs/ice.webp) | ![A star walks on the moon, with the earth in the sky](docs/moon.webp) |
| It has never seen a slope | One eighth of the grip | One sixth of the weight |

First it tries what it learned in the meadow. That fails more often than not, and then it practises.

### Let it race

<p align="center"><img src="docs/race.webp" alt="Five lanes: the creature, a star, a cat, a spider, and the creature as it was at attempt 27, still at the start" width="100%"></p>

Against the samples, against your earlier drawings, and against its own younger self.

## How does it learn so fast?

The usual way to learn to walk is to guess: change something at random, look whether it helped, a few thousand times.
Emekle does not guess. It knows the physics of its own body, forwards **and backwards**.

| 1. It tries | 2. It looks back |
|:--|:--|
| ![A net of red and blue springs in the shape of the creature](docs/step-1.webp) | ![The same net in the dark, a few springs glow](docs/step-2.webp) |
| The drawing becomes a soft net of about 75 points and 175 springs. Every spring is a muscle. A brain of 32 cells feels the body, hears a beat, and tells every muscle fifty times a second to get longer (red) or shorter (blue). | The attempt is worked through once more, from its end to its start. For every muscle at every moment that answers one question: *would we have come further if it had pulled a little differently?* The bright ones matter most. |
| **3. It changes a little** | **4. It tries again** |
| ![The attempt before in grey, 40 centimetres, and the one after in orange, 49 centimetres](docs/step-3.webp) | ![The same creature after 3, 138, 339 and 978 attempts, each one further along](docs/step-4.webp) |
| The roughly 8,000 connections in the brain move a small step in the direction of the answer. Grey is the attempt before, orange the one right after. | That is all. Nobody showed it how to take a step. |

These pictures come from the **?** button on the page. It shows the same four steps for your own drawing, with the real
numbers of its own lesson.

### What is looking back worth?

The same body and the same brain, once with looking back and once with guessing (`node tools/blind.mjs`):

| Speed after the lesson | Cat | Letter A | Monster |
|---|--:|--:|--:|
| **Looking back, 210 attempts** | **0.78 m/s** | **0.77 m/s** | **0.75 m/s** |
| Guessing, 420 attempts, the best of three settings | 0.11 m/s | 0.38 m/s | 0.01 m/s |

Guessing gets there too, it only takes longer: after 3,000 attempts the cat and the letter are at least as fast.

## What it can do, and what it cannot

Every number here comes from the tools in this repository, on one desktop computer with twelve threads.

- **It learns to walk.** 27 of 28 lessons with fourteen different drawings end with a body that walks for ten seconds
  without falling, usually at just under 0.8 m/s. The bodies are one metre long.
- **It copes with hills, ice and the moon.** 23 of 24 lessons with eight drawings succeed. The stick figure did not manage
  the hills.
- **It rarely falls.** All fourteen strolled about for two minutes each and changed direction every few seconds. They fell
  16 times in those 28 minutes.

And the other side:

- **Stick figures are the hardest.** Two thin legs and no feet are hard for anybody. They need more attempts, fall more
  often, and now and then a lesson fails. There is a button to practise some more.
- **The world is flat.** A body has a left and a right but no depth, and its legs do not collide with each other.
- **Whatever moves well is allowed.** Some creatures walk, some shuffle, and the cactus hops.
- **Tried in Chromium on Windows only**, at desktop and phone sizes. Not yet on a real phone, in Safari or in Firefox. On
  a phone the lessons will take longer.

## For the curious

There is nothing to install for development either, only Node 20 or newer.

```
npm start         # http://localhost:4182, straight from the sources
npm test          # the derivative, drawings, links, scissors, and a cat that has to learn to walk
npm run build     # writes dist/index.html
```

| File | What is in it |
|---|---|
| [`src/physics.js`](src/physics.js) | The soft body, forwards and backwards |
| [`src/brain.js`](src/brain.js) | Senses, brain, one attempt and its way back |
| [`src/school.js`](src/school.js) | Lessons: when to go on, when to begin again, how fast to ask for |
| [`src/draw.js`](src/draw.js), [`src/mesh.js`](src/mesh.js) | Crayons, the cut-out shape, links, and the net inside a shape |
| [`src/creature.js`](src/creature.js) | Body, eyes, scissors |
| [`src/view.js`](src/view.js), [`src/sound.js`](src/sound.js) | The paper theatre in WebGL 2, the footsteps in Web Audio |
| [`src/app.js`](src/app.js), [`src/book.js`](src/book.js) | The page, and the four steps behind the **?** |

The run backwards is written by hand, without a library for automatic derivatives. The first test in the project compares
it with the difference between two real runs, on flat and on bumpy ground.

Three things had to be found out before anything walked. They may help if you want to build something like it:

1. **Messages from the future get too loud.** A body that bounces is chaotic, and the run backwards explodes. So at every
   tick the message is turned down to a limit.
2. **Falling forward is the fastest way to cover half a metre.** A body that finds this out never learns to walk. It helps
   to ask for a slow pace first and to raise it only when the body keeps up.
3. **Standing is a skill of its own.** There is one brain for right, one for left and one for standing still, which
   catches the body between two directions. Without it the creatures fell about ten times as often.

## Thanks

Learning through the physics itself is an idea from research, above all
[DiffTaichi](https://arxiv.org/abs/1910.00935) and
[Complex Locomotion Skill Learning via Differentiable Physics](https://arxiv.org/abs/2206.02341).
[Algovivo](https://github.com/juniorrojas/algovivo) showed soft creatures of springs and muscles in the browser before.
The code here was written from scratch.

[MIT License](LICENSE). Do with it what you like.
