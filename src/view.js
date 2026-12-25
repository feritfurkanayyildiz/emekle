// The stage: a paper theatre in WebGL 2. The scenery is one shader, every creature is its drawing on a soft net.

import { WORLDS } from './worlds.js';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
/** sky above, sky below, three rows of hills from far to near, ground, soil, grass, light, haze */
export const LOOKS = {
  meadow: { top: '#58c4ea', low: '#fff0bd', far: '#a5dfd0', mid: '#6cc79a', near: '#3faf75', ground: '#2f9e5c', soil: '#8a5a3c', tuft: '#1f8a4c', sun: '#ffd23e', cloud: 1, stars: 0, hill: 1, post: '#fffdf8' },
  hills: { top: '#ff8f6b', low: '#ffe39b', far: '#f7a6a0', mid: '#d96a94', near: '#93478f', ground: '#6a3b8c', soil: '#3f2560', tuft: '#8b53b0', sun: '#fff1a8', cloud: 1, stars: 0, hill: 1.5, post: '#ffe9f3' },
  ice: { top: '#6a86e8', low: '#d9f7f4', far: '#c3dcf7', mid: '#9cc4f0', near: '#76a8e6', ground: '#e4f8ff', soil: '#8fd0ee', tuft: '#ffffff', sun: '#ffffff', cloud: 0.6, stars: 0, hill: 2.1, post: '#33689f' },
  moon: { top: '#0e1036', low: '#4b2f7d', far: '#4a3f86', mid: '#6a5aa6', near: '#8b7cc0', ground: '#c9c1e6', soil: '#8a7db8', tuft: '#ded8f2', sun: '#5fc3f0', cloud: 0, stars: 1, hill: 0.8, post: '#4a3d80' },
};

const QUAD = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

const COMMON = `#version 300 es
precision highp float;
uniform vec2 size; uniform vec3 cam; uniform float time, front, dark; uniform vec4 kind;
uniform vec3 cTop, cLow, cFar, cMid, cNear, cGround, cSoil, cTuft, cSun;
uniform highp sampler2D land; uniform float lanes;
out vec4 col;
float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float height(float x) {
  if (kind.w < .5) return 0.;
  float u = clamp((x + 40.) * 10., 0., 799.99), i = floor(u);
  return mix(texelFetch(land, ivec2(int(i), 0), 0).r, texelFetch(land, ivec2(int(i) + 1, 0), 0).r, u - i);
}`;

const SCENE = COMMON + `
float rows(float x, float k) { return .5 * sin(x * 1.1 + k * 5.) + .3 * sin(x * 2.3 + k * 11.) + .2 * sin(x * 4.7 + k * 3.); }
// A sheet of coloured paper: its colour below the edge, a light rim, and a soft shadow on whatever is behind it.
void sheet(inout vec3 c, vec3 own, float d, float px, float depth) {
  c *= 1. - .22 * (1. - dark * .4) * exp(-max(d, 0.) / depth) * step(0., d);
  float in_ = smoothstep(px, -px, d);
  c = mix(c, own + .10 * smoothstep(-3.5 * px, 0., d), in_);
}
void main() {
  vec2 uv = gl_FragCoord.xy / size; float px = 1. / cam.z;
  vec2 w = (gl_FragCoord.xy - size * vec2(.5, 0.)) * px + vec2(cam.x, cam.y);
  vec2 s = (gl_FragCoord.xy - size * vec2(.5, 0.)) * px; s.y -= -cam.y;              // metres on the screen, ground at zero
  float fibre = noise(gl_FragCoord.xy * .35) * .5 + noise(gl_FragCoord.xy * vec2(.9, .12)) * .5 - .5;
  vec3 c = mix(cLow, cTop, smoothstep(.1, 2.7, s.y));
  float rays = 0.;
  if (kind.y > .5) {
    vec2 g = vec2(s.x + cam.x * .02, s.y) * 5.; vec2 id = floor(g); float h = hash(id);
    vec2 q = fract(g) - .5 - .6 * (vec2(hash(id + 3.), hash(id + 7.)) - .5);
    float r = .03 + .06 * h * h;
    c += step(.55, h) * smoothstep(r, r * .3, abs(q.x) + abs(q.y)) * (.6 + .4 * sin(time * (1. + 2. * h) + h * 40.));
  }
  // The sun, or the earth seen from the moon.
  vec2 o = s - vec2(min(size.x * px * .5 - .62, 2.1), min((size.y * px + cam.y) - .75, 2.45)); float a = atan(o.y, o.x), r = length(o);
  if (kind.y < .5) sheet(c, mix(cSun, vec3(1), .35), r - .29 - .022 * sin(a * 14. + time * .35), px, .05);
  sheet(c, cSun, r - .23, px, .04);
  if (kind.y > .5) { float land_ = smoothstep(.5, .54, noise(o * 7. + vec2(time * .05, 3.))); c = mix(c, vec3(.42, .82, .5), land_ * smoothstep(px, -px, r - .222)); c *= 1. - .45 * smoothstep(-.1, .3, o.x - o.y * .3) * smoothstep(px, -px, r - .23); }
  // Clouds
  for (float i = 0.; i < 4.; i++) {
    float span = 9., x = mod(s.x + cam.x * .06 + time * (.02 + .008 * i) + i * 2.6 + span * .5, span) - span * .5;
    vec2 q = vec2(x, s.y - 1.75 - .28 * sin(i * 2.4)); float z = .7 + .3 * fract(i * .37);
    float d = min(min(length(q) - .2 * z, length(q - vec2(.22, -.04) * z) - .15 * z), min(length(q + vec2(.23, .05) * z) - .13 * z, max(abs(q.y + .1 * z) - .075 * z, abs(q.x) - .27 * z)));
    vec3 was = c; sheet(c, vec3(1., .995, .98), d, px, .05); c = mix(was, c, kind.x);
  }
  float tall = kind.z;
  sheet(c, cFar, s.y - .62 - .2 * tall * rows(s.x * .8 + cam.x * .10, 1.), px, .07);
  sheet(c, cMid, s.y - .40 - .15 * tall * rows(s.x * 1.1 + cam.x * .22, 2.), px, .07);
  sheet(c, cNear, s.y - .17 - .10 * tall * rows(s.x * 1.4 + cam.x * .45, 3.), px, .07);
  // The race: one strip of paper per lane, the start and the finish are painted on them.
  for (float i = lanes - 1.; i >= 1.; i--) {
    vec3 own = mix(cGround, vec3(1.), .07 + .09 * mod(i, 2.)); float y = i * .36 - w.y;
    if (w.x > 8. && w.x < 8.16) own = mix(vec3(.17, .16, .23), vec3(1.), mod(floor(w.x / .08) + floor(w.y / .08), 2.));
    if (abs(w.x) < .02) own = vec3(1.);
    sheet(c, own, -y - .012, px, .05);
  }
  float g = height(w.x);
  sheet(c, cGround, w.y - g - .012, px, .06);
  float under = g - w.y;
  if (lanes > .5 && under > -.012 && w.x > 8. && w.x < 8.16) c = mix(vec3(.17, .16, .23), vec3(1.), mod(floor(w.x / .08) + floor(w.y / .08), 2.));
  if (lanes > .5 && under > -.012 && abs(w.x) < .02) c = vec3(1.);
  vec3 stripe = mix(cGround, cTuft, .5 * smoothstep(.3, .85, noise(vec2(w.x * 3. + w.y * 2., 2.))));
  c = mix(c, stripe, smoothstep(-px, px, under - .02) * .55);
  sheet(c, cSoil, w.y - g + .13 + .022 * sin(w.x * 9.) + .012 * sin(w.x * 23.), px, .05);
  sheet(c, cSoil * .82, w.y - g + .34 + .03 * sin(w.x * 3.7 + 1.), px, .05);
  if (under > .16) { vec2 q = vec2(w.x, under) * 5.; vec2 id = floor(q); float h = hash(id + 9.); vec2 f = fract(q) - .5; float d = length(f * vec2(1., 1.5) - .25 * (vec2(hash(id), hash(id + 1.)) - .5)) - .05 - .13 * h; c = mix(c, c * 1.16 + .02, step(.72, h) * smoothstep(px * 5., -px * 5., d)); }
  c += fibre * .055;
  col = vec4(c, 1.);
}`;

const FRONT = COMMON + `
void main() { // blades of grass, tufts of snow or little stones in front of the feet
  float px = 1. / cam.z; vec2 w = (gl_FragCoord.xy - size * vec2(.5, 0.)) * px + vec2(cam.x, cam.y);
  float a = 0.; vec3 c = cTuft;
  for (float k = -1.; k <= 1.; k++) {
    float id = floor(w.x * 3.2) + k, h = hash(vec2(id, 5.));
    if (h < .45) continue;
    float x0 = (id + .5 + .35 * (hash(vec2(id, 8.)) - .5)) / 3.2, y = w.y - height(x0) + .015;
    for (float b = -1.; b <= 1.; b++) {
      float tall = (.05 + .05 * h) * (b == 0. ? 1. : .72), bend = b * .028 + .012 * sin(time * 1.4 + id + b);
      float t = clamp(y / tall, 0., 1.), d = kind.y > .5 ? length(vec2(w.x - x0 - b * .03, y - .012)) - .018 * h : abs(w.x - x0 - b * .012 - bend * t * t) - .009 * (1. - t);
      if (y < tall && y > -.02) a = max(a, smoothstep(px * .7, -px * .7, d));
    }
  }
  col = vec4(c * a, a);
}`;

const PAPER_V = `#version 300 es
layout(location = 0) in vec2 at; layout(location = 1) in vec2 uv; layout(location = 2) in float glow;
uniform vec2 size, off; uniform vec3 cam; out vec2 t; out float g;
void main() { vec2 p = (at + off - cam.xy) * cam.z; gl_Position = vec4(p / size * 2. - vec2(0., 1.), 0., 1.); t = uv; g = glow; }`;
const PAPER_F = `#version 300 es
precision highp float; in vec2 t; in float g; out vec4 col;
uniform sampler2D pic; uniform float mode, fade, muscles; uniform vec3 tone;
void main() {
  if (mode > .5) { float a = textureLod(pic, t, mode > 1.5 ? 0. : 3.6).a; if (mode > 1.5) a = smoothstep(.35, .65, a); col = vec4(tone, 1.) * a * fade; return; }
  vec4 c = texture(pic, t); float a = smoothstep(.35, .65, c.a); vec3 p = c.a > .01 ? c.rgb / c.a : c.rgb;
  p = mix(p, g > 0. ? vec3(1., .2, .25) : vec3(.1, .35, 1.), muscles * min(.85, abs(g) * 1.1));
  col = vec4(p, 1.) * a * fade;
}`;

export function makeView(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, premultipliedAlpha: true, preserveDrawingBuffer: false });
  if (!gl) return null;
  const program = (v, f) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const scene = program(QUAD, SCENE), front = program(QUAD, FRONT), paper = program(PAPER_V, PAPER_F), empty = gl.createVertexArray();
  const land = gl.createTexture();
  const upload = (heights) => {
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, land);
    const h = new Float32Array(801); if (heights) h.set(heights);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 801, 1, 0, gl.RED, gl.FLOAT, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE0);
  };
  let colours = null, look = null, bumpy = false;
  const NAMES = { cTop: 'top', cLow: 'low', cFar: 'far', cMid: 'mid', cNear: 'near', cGround: 'ground', cSoil: 'soil', cTuft: 'tuft', cSun: 'sun' };
  const view = {
    gl,
    setWorld(name, now = false) {
      look = LOOKS[name];
      const want = Object.fromEntries(Object.values(NAMES).map((k) => [k, hex(look[k])]));
      want.kind = [look.cloud, look.stars, look.hill];
      view.want = want; bumpy = !!WORLDS[name].land.heights; upload(WORLDS[name].land.heights);
      if (now || !colours) colours = JSON.parse(JSON.stringify(want));
    },
    /** Hands a drawing to the graphics card. `picture` is a canvas with the cut-out paper body. */
    makeSkin(creature, picture) {
      const { rest, tris, origin, body } = creature, n = body.n;
      // The net ends a little inside the paper. Every point of the rim gets a partner further out, which moves along.
      const near = Array.from({ length: n }, () => new Set()), rim = [];
      for (let e = 0; e < body.ns; e++) { near[body.a[e]].add(body.b[e]); near[body.b[e]].add(body.a[e]); }
      const outer = new Int32Array(n).fill(-1);
      for (let i = 0; i < n; i++) if (body.rim[i]) { outer[i] = n + rim.length; rim.push(i); }
      // In an inner corner there is no room for that.
      const angle = new Float64Array(n);
      for (const t of tris) for (let q = 0; q < 3; q++) { const [a, b, c] = [t[q], t[(q + 1) % 3], t[(q + 2) % 3]]; const u = Math.atan2(rest[2 * b + 1] - rest[2 * a + 1], rest[2 * b] - rest[2 * a]) - Math.atan2(rest[2 * c + 1] - rest[2 * a + 1], rest[2 * c] - rest[2 * a]); angle[a] += Math.abs(Math.atan2(Math.sin(u), Math.cos(u))); }
      const mean = rim.map((i) => [...near[i]]), reach = rim.map((i, k) => { let x = 0, y = 0; for (const j of mean[k]) { x += rest[2 * j] / mean[k].length; y += rest[2 * j + 1] / mean[k].length; } return Math.min(0.9, (angle[i] > 3.9 ? 0.06 : angle[i] < 2.2 ? 0.6 : 0.35) * origin.spacing / Math.max(1e-3, Math.hypot(rest[2 * i] - x, rest[2 * i + 1] - y))); });
      const index = tris.flat(), sides = new Map();
      for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = p < q ? `${p},${q}` : `${q},${p}`; sides.set(k, (sides.get(k) || 0) + 1); }
      const border = [];
      for (const [k, v] of sides) if (v === 1) { const [p, q] = k.split(',').map(Number); border.push(p, q, outer[p], q, outer[q], outer[p]); }
      const total = n + rim.length, pos = new Float32Array(2 * total), uv = new Float32Array(2 * total), glow = new Float32Array(total);
      const place = (x, out) => {
        for (let i = 0; i < 2 * n; i++) out[i] = x[i];
        rim.forEach((i, k) => { let mx = 0, my = 0; for (const j of mean[k]) { mx += x[2 * j]; my += x[2 * j + 1]; } mx /= mean[k].length; my /= mean[k].length; out[2 * (n + k)] = x[2 * i] + reach[k] * (x[2 * i] - mx); out[2 * (n + k) + 1] = x[2 * i + 1] + reach[k] * (x[2 * i + 1] - my); });
      };
      place(rest, pos);
      for (let i = 0; i < total; i++) { const [u, v] = origin.sheet(pos[2 * i], pos[2 * i + 1]); uv[2 * i] = u; uv[2 * i + 1] = v; }
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const buffer = (data, loc, k, use) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, k, gl.FLOAT, false, 0, 0); return b; };
      const bPos = buffer(pos, 0, 2, gl.DYNAMIC_DRAW), bUv = buffer(uv, 1, 2, gl.STATIC_DRAW), bGlow = buffer(glow, 2, 1, gl.DYNAMIC_DRAW);
      // The border first, so that the body itself lies on top of it.
      const all = new Uint16Array([...border, ...index]), bi = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bi); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, all, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return {
        update(x, act, strength) {
          place(x, pos);
          gl.bindBuffer(gl.ARRAY_BUFFER, bPos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
          if (act) {
            glow.fill(0);
            for (let e = 0; e < body.ns; e++) { glow[body.a[e]] += act[e]; glow[body.b[e]] += act[e]; }
            for (let i = 0; i < n; i++) glow[i] *= 1.6 / (strength * near[i].size);
            rim.forEach((i, k) => { glow[n + k] = glow[i]; });
            gl.bindBuffer(gl.ARRAY_BUFFER, bGlow); gl.bufferSubData(gl.ARRAY_BUFFER, 0, glow);
          }
        },
        draw() { gl.bindVertexArray(vao); gl.bindTexture(gl.TEXTURE_2D, tex); gl.drawElements(gl.TRIANGLES, all.length, gl.UNSIGNED_SHORT, 0); },
        free() { gl.deleteVertexArray(vao); gl.deleteTexture(tex); for (const b of [bPos, bUv, bGlow, bi]) gl.deleteBuffer(b); },
      };
    },
    /**
     * cam: { x, y, scale } - middle of the picture, lower edge and pixels per metre.
     * things: [{ skin, x, act, strength, fade, lane, muscles }] from back to front.
     */
    draw(cam, things, time, dt, lanes = 0) {
      const W = canvas.width, H = canvas.height, f = 1 - Math.exp(-dt * 4);
      for (const k in view.want) colours[k] = colours[k].map((v, i) => v + (view.want[k][i] - v) * f);
      gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.bindVertexArray(empty);
      const setup = ({ p, u }) => {
        gl.useProgram(p); gl.uniform2f(u.size, W, H); gl.uniform3f(u.cam, cam.x, cam.y, cam.scale); gl.uniform1f(u.time, time);
        for (const k in NAMES) if (u[k]) gl.uniform3fv(u[k], colours[NAMES[k]]);
        gl.uniform4f(u.kind, colours.kind[0], colours.kind[1], colours.kind[2], bumpy ? 1 : 0); gl.uniform1f(u.dark, colours.kind[1]); gl.uniform1i(u.land, 1); gl.uniform1f(u.lanes, lanes);
      };
      setup(scene); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(paper.p); const { u } = paper;
      gl.uniform2f(u.size, W, H); gl.uniform3f(u.cam, cam.x, cam.y, cam.scale); gl.uniform1i(u.pic, 0);
      for (const t of things) {
        t.skin.update(t.x, t.muscles ? t.act : null, t.strength || 1);
        const lane = t.lane || 0, fade = t.fade ?? 1;
        gl.uniform1f(u.muscles, t.muscles || 0);
        gl.uniform1f(u.mode, 1); gl.uniform3f(u.tone, 0.05, 0.05, 0.16); gl.uniform1f(u.fade, 0.30 * fade); gl.uniform2f(u.off, 0.045, lane - 0.035); t.skin.draw();
        gl.uniform1f(u.mode, 2); gl.uniform3f(u.tone, 0.72, 0.70, 0.76); gl.uniform1f(u.fade, fade); gl.uniform2f(u.off, 0.006, lane - 0.008); t.skin.draw();
        gl.uniform1f(u.mode, 0); gl.uniform2f(u.off, 0, lane); t.skin.draw();
      }
      gl.bindVertexArray(empty); setup(front); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
  return view;
}
