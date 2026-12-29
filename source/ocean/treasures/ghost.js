// SpecTerm: a ghost of a jellyfish. In its bell, where others carry their heart, a prompt is waiting.
import * as THREE from 'three';
import { stuff, CLEAR } from './water.js';

const BELL = /* glsl */ `
uniform float uBeat, uKick;
float beat(float q) { float s = .5 + .5 * sin(uBeat - q * 1.1); return s * s * (1. + uKick * .6); }
vec3 bell(float a, float q) {
  float p = beat(q), w = q * 1.86, lobes = cos(a * 16.) * smoothstep(.80, 1., q);
  float r = sin(w) * (1. - .24 * p * q * q) * (1. + .018 * lobes), y = cos(w) * .86 + .10 * p * (1. - q) - .030 * lobes * smoothstep(.85, 1., q);
  r += .012 * sin(a * 5. + uTime * 1.3) * q;
  return vec3(cos(a) * r, y, sin(a) * r);
}
`;
const skin = {
  vertex: /* glsl */ `
uniform float uTime; varying vec2 vOn; ${BELL}
void main() {
  float a = uv.x * 6.28319, q = uv.y; vOn = vec2(a, q); vec3 p = bell(a, q);
  vec3 s = bell(a + .02, q) - p, t = bell(a, q + .01) - p, n = normalize(cross(t, s)); if (q < .01) n = vec3(0., 1., 0.);
  stand(p, n);
}`,
  fragment: /* glsl */ `
varying vec2 vOn; uniform float uKick, uOpen, uBeat;
void main() {
  vec3 N = normalize(vNormalW), V = normalize(cameraPosition - vWorld); float back = dot(N, V) < 0. ? 1. : 0.; if (back > .5) N = -N;
  float face = clamp(dot(N, V), 0., 1.), rim = pow(1. - face, 2.3), a = vOn.x, q = vOn.y;
  float ribs = pow(abs(cos(a * 8.)), 26.) * smoothstep(.10, .3, q), hem = smoothstep(.90, 1., q), net = dance(vWorld);
  float four = abs(cos(a * 2.)), heart = smoothstep(.055, .0, abs(q - (.30 + .10 * four)) - .012) * smoothstep(.12, .5, four); // the four leaves inside every moon jelly
  vec3 hue = mix(vec3(.50, .86, 1.), pearl(face, q * .8), .35);
  vec3 c = hue * (rim * .95 + .06) + vec3(.75, .95, 1.) * (ribs * .16 + hem * .30);
  c += vec3(1., .42, .20) * heart * .55;                                                       // the colour of rust
  c += vec3(.25, 1., .72) * (.10 + .35 * uKick) * exp(-q * q * 5.);                              // the prompt shines through
  c += water(reflect(-V, N)) * (.10 + .5 * rim) + net * hue * .35;
  float solid = clamp(.05 + rim * .42 + hem * .18 + heart * .30 + ribs * .05, 0., .8);
  float wave = .75 + .35 * sin(uBeat - q * 3.); c *= wave * mix(1., .55, back);
  gl_FragColor = veil(c * uOpen, solid * uOpen, vDepth);
}`,
};
// Everything that trails behind: thin threads from the hem, and four frilled arms from the middle.
const trail = {
  vertex: /* glsl */ `
attribute vec4 aRoot; uniform float uTime; uniform vec3 uDrift; varying vec3 vOn; ${BELL}
vec3 line(float a, float s, float arm, float k) {
  vec3 p = arm > .5 ? vec3(cos(a) * .10, .30, sin(a) * .10) : bell(a, 1.); float len = arm > .5 ? 2.0 : 2.1 + .7 * k, t = uTime * 1.1;
  p.y -= s * len * (1. - .06 * beat(1.)); float m = s * (arm > .5 ? .16 : .24), f = t - s * 4.2 + k * 6.;
  p.x += m * (sin(f) + .5 * sin(f * 1.7 + 2.)) - p.x * s * .35; p.z += m * (cos(f * .9 + k * 3.) + .4 * sin(f * 2.1)) - p.z * s * .35;
  return p + uDrift * s * s * 1.2;
}
void main() {
  float s = uv.y, arm = aRoot.y, k = aRoot.z, a = aRoot.x; vec3 p = line(a, s, arm, k), t = normalize(line(a, s + .01, arm, k) - p);
  vec3 eye = normalize((inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz - p), side = normalize(cross(t, eye)); float x = uv.x * 2. - 1.;
  if (arm > .5) { side = normalize(cross(t, vec3(cos(a + s * 5.), 0., sin(a + s * 5.)))); p += side * x * .13 * (1. - s * .8) + cross(side, t) * sin(s * 46. + x * 2. - uTime * 1.5 + k * 9.) * .040 * abs(x) * (1. - s * .6); }
  else p += side * x * (.013 * (1. - s) + .0035);
  vOn = vec3(x, s, arm); stand(p, cross(side, t));
}`,
  fragment: /* glsl */ `
varying vec3 vOn; uniform float uKick, uOpen, uBeat;
void main() {
  float x = abs(vOn.x), s = vOn.y; vec3 c; float a;
  if (vOn.z > .5) { a = (.10 + .30 * pow(x, 3.)) * (1. - s * s) * smoothstep(.0, .22, s); c = mix(vec3(.55, .82, 1.), vec3(1., .72, .62), .35 * (1. - s)) * (a * 1.5 + .10 * dance(vWorld)); }
  else { a = (1. - x) * .5 * (1. - s); float bead = pow(.5 + .5 * sin(s * 70. - uBeat * 2.), 8.); c = vec3(.62, .92, 1.) * a * (1. + 1.3 * bead + uKick * 2.); }
  gl_FragColor = veil(c * uOpen, a * .55 * uOpen, vDepth);
}`,
};
const prompt = {
  vertex: /* glsl */ `
varying vec2 vOn; void main() {
  vOn = position.xy; vec3 c = (modelMatrix * vec4(0., 0., 0., 1.)).xyz, o = cameraPosition - c; o.y *= .4; o = normalize(o); vec3 r = normalize(cross(vec3(0., 1., 0.), o)), u = cross(o, r);
  vWorld = c + (r * position.x + u * position.y) * length(modelMatrix[0].xyz); vNormalW = o; vec4 m = viewMatrix * vec4(vWorld, 1.); vDepth = -m.z; gl_Position = projectionMatrix * m;
}`,
  fragment: /* glsl */ `
varying vec2 vOn; uniform float uKick, uOpen;
float bar(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
void main() {
  vec2 p = vOn / .30; float d = min(bar(p, vec2(-.62, .42), vec2(-.12, .02)), bar(p, vec2(-.12, .02), vec2(-.62, -.38)));
  float on = step(.42, fract(uTime * .95)); float c = bar(p, vec2(.12, -.40), vec2(.66, -.40));
  float line = smoothstep(.105, .070, d) + smoothstep(.105, .070, c) * on, halo = exp(-d * 4.6) + exp(-c * 4.6) * on, edge = 1. - smoothstep(.75, 1.6, length(p));
  vec3 l = vec3(.92, 1., .96) * line + vec3(.10, .95, .60) * halo * (.85 + uKick) * edge;
  gl_FragColor = veil(l * uOpen, min(1., line) * .8 * uOpen, vDepth);
}`,
};

export function makeGhost({ globals, site }) {
  const own = { uBeat: { value: 0 }, uKick: { value: 0 }, uOpen: { value: 1 }, uDrift: { value: new THREE.Vector3() } };
  const object = new THREE.Group(), body = new THREE.Group();
  const dome = new THREE.PlaneGeometry(1, 1, 224, 34), hood = new THREE.Mesh(dome, stuff(globals, site, { ...skin, own, ...CLEAR }));
  const strip = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1, 6, 56)), roots = [];
  for (let i = 0; i < 32; i++) roots.push(((i + .5) / 32) * Math.PI * 2, 0, Math.random(), 0);
  for (let i = 0; i < 4; i++) roots.push((i / 4) * Math.PI * 2 + .4, 1, Math.random(), 0);
  strip.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(roots), 4));
  strip.instanceCount = 36;
  const tail = new THREE.Mesh(strip, stuff(globals, site, { ...trail, own, ...CLEAR })), sign = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), stuff(globals, site, { ...prompt, own, ...CLEAR }));
  sign.position.y = .34;
  [tail, sign, hood].forEach((m, i) => { m.renderOrder = 3 + i; m.frustumCulled = false; body.add(m); });
  body.scale.setScalar(.31);
  object.add(body);
  site.uGlowColor.value.setRGB(.16, .85, .72);
  const at = new THREE.Vector3(), fast = new THREE.Vector3(), here = new THREE.Vector3(), away = new THREE.Vector3();
  let beat = 0, kick = 0;
  return {
    object,
    poke() { kick = 1; fast.y += .9; },
    update({ time, dt, scroll, open, point }) {
      kick *= Math.exp(-dt * 1.8);
      beat += dt * (1.9 + kick * 7 + Math.min(4, Math.abs(scroll) * 20));
      // it shies away from the cursor and drifts back
      object.getWorldPosition(here).add(at);
      away.subVectors(here, point);
      const near = Math.exp(-away.lengthSq() * 7), push = Math.max(0, Math.sin(beat)) ** 2;
      fast.addScaledVector(away.normalize(), near * dt * .75);
      fast.y += push * dt * .11 - dt * .042;
      fast.addScaledVector(at, -dt * 1.5).multiplyScalar(Math.exp(-dt * 1.3));
      at.addScaledVector(fast, dt);
      body.position.copy(at);
      body.position.y += .13;
      body.rotation.set(.16 + fast.z * .8, time * .10, -.12 - fast.x * 1.1 + Math.sin(time * .4) * .05);
      own.uDrift.value.lerp(away.copy(fast).multiplyScalar(-1.6), 1 - Math.exp(-dt * 4));
      own.uBeat.value = beat;
      own.uKick.value = kick;
      own.uOpen.value = open;
    },
  };
}
