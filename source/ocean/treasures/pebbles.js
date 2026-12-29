// What lies in the shell: pieces of sea glass with the names of the tools, a pearl before every line, and the air that escapes.
import * as THREE from 'three';
import { stuff, CLEAR } from './water.js';
import { PAGE } from './page.js';

const HIGH = .037; // half the height of a piece of glass
const glass = {
  vertex: /* glsl */ `
attribute vec4 aAt; attribute float aNumber; uniform float uHot[5], uLaid, uTime; varying vec2 vPage; varying vec3 vOwn; varying float vHot;
void main() {
  float h = uHot[int(aNumber)], t = clamp(uLaid * 2.2 - aNumber * .24, 0., 1.), e = t * t * (3. - 2. * t), r = ${HIGH.toFixed(3)};
  vec3 p = vec3(position.x * r * 1.05 + sign(position.x) * (aAt.w - r), position.y * r * (1. + .05 * sin(position.x * 2. + aNumber * 3.)), position.z * r * .52);
  p.y += .0022 * sin(p.x * 34. + aNumber * 5.); vPage = aAt.xy + p.xy;
  vec3 n = normalize(position * vec3(1., 1., 1.7)); float tilt = h * .10 * sin(uTime * 2. + aNumber); p.yz = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * p.yz;
  p *= (.6 + .4 * e) * (1. + .07 * h); vOwn = position; vHot = h;
  stand(vec3(aAt.xy, aAt.z + .012 + .030 * h - (1. - e) * .07) + p, n);
}`,
  fragment: /* glsl */ `
varying vec2 vPage; varying vec3 vOwn; varying float vHot; uniform sampler2D uPage; uniform vec3 uGlass; uniform float uLaid;
void main() {
  vec3 N = normalize(vNormalW), V = normalize(cameraPosition - vWorld), a = textureLod(uNoise, vPage * 3., 1.).rgb; vec3 n = normalize(N + (a - .5) * .16);
  float face = clamp(dot(n, V), 0., 1.), rim = pow(1. - face, 1.6), up = N.y * .5 + .5, near = lamp(vWorld);
  vec2 at = (vPage - vec2(${PAGE.x.toFixed(3)}, ${PAGE.y.toFixed(3)})) / vec2(${PAGE.w.toFixed(3)}, ${PAGE.h.toFixed(3)});
  float ink = texture2D(uPage, at).r;
  vec3 c = uGlass * (.09 + .10 * a.g) * (.6 + .5 * up);                                  // ground dull by the sand
  c += uGlass * (smoothstep(.25, -.9, vOwn.y) * .34 + rim * .55) * (1. + 1.2 * vHot + .9 * near);  // light gathers below and at the edge
  c += water(reflect(-V, n)) * (.10 + .5 * rim) + vec3(.8, .95, 1.) * smoothstep(.55, .85, N.y) * smoothstep(1., .4, abs(vOwn.x)) * .10;
  c += uGlass * dance(vWorld) * .5 + uGlass * vHot * .16;
  c = mix(c, vec3(.93, .99, 1.), ink * (.92 + .08 * vHot));
  gl_FragColor = vec4(haze(c * (.25 + .75 * smoothstep(.1, .7, uLaid)), vDepth), step(.45, rim));
}`,
};
const bead = {
  vertex: /* glsl */ `
attribute vec4 aAt; attribute float aNumber; uniform float uLines[3], uLaid; varying float vHot;
void main() { vHot = uLines[int(aNumber)]; float t = clamp(uLaid * 2.2 - aNumber * .2, 0., 1.); stand(aAt.xyz + position * aAt.w * t * (1. + .30 * vHot), normal); }`,
  fragment: /* glsl */ `
varying float vHot;
void main() {
  vec3 N = normalize(vNormalW), V = normalize(cameraPosition - vWorld); float face = clamp(dot(N, V), 0., 1.); vec3 skin = pearl(face, .35);
  vec3 c = mix(vec3(.80, .80, .78), skin, .28) * (.24 + .60 * (N.y * .5 + .5) + .35 * face) + water(reflect(-V, N)) * .30 + vec3(1.) * .8 * pow(max(0., dot(reflect(-V, N), normalize(vec3(-.35, .75, .55)))), 40.);
  c += vec3(1., .80, .48) * vHot * (.30 + .5 * pow(1. - face, 2.)) + c * lamp(vWorld) * .5;
  gl_FragColor = vec4(haze(c, vDepth), 1.);
}`,
};
const air = {
  vertex: /* glsl */ `
attribute vec4 aSeed; uniform float uAge, uDots, uTime; varying float vLit;
void main() {
  float t = uAge - aSeed.x * 1.1, a = max(t, 0.), s = .25 + .75 * aSeed.y * aSeed.y; vLit = step(0., t) * smoothstep(3.6, 2.2, a + aSeed.z);
  vec3 p = vec3((aSeed.z - .5) * 1.5, .75 + .62 * sin(aSeed.z * 3.14), .10 + .2 * aSeed.w); // out of the gap between the lips
  p.y += a * (.34 + .30 * s) + a * a * .05; p.z += .5 * (1. - exp(-a * 2.)) * aSeed.w; p.x += .05 * sin(a * (4. + 3. * aSeed.w) + aSeed.x * 20.) * min(1., a) + (aSeed.z - .5) * a * .12;
  vec4 w = modelMatrix * vec4(p, 1.); vWorld = w.xyz; vNormalW = vec3(0.); vec4 m = viewMatrix * w; vDepth = -m.z; gl_Position = projectionMatrix * m; gl_PointSize = vLit > 0. ? uDots * 2.6 * s / vDepth : 0.;
}`,
  fragment: /* glsl */ `
varying float vLit;
void main() {
  vec2 p = (gl_PointCoord - .5) * 2.; p.y = -p.y; float d = dot(p, p); if (d > 1.) discard; vec3 n = vec3(p, sqrt(1. - d)); float rim = pow(1. - n.z, 2.);
  float shine = pow(max(0., dot(n, normalize(vec3(-.4, .7, .6)))), 24.) + .5 * pow(max(0., dot(n, normalize(vec3(.4, -.7, .5)))), 14.);
  gl_FragColor = veil((vec3(.45, .85, 1.) * rim * .9 + vec3(.95, 1., 1.) * shine) * vLit, rim * .25 * vLit, vDepth);
}`,
};

const instanced = (shape, at) => {
  const g = new THREE.InstancedBufferGeometry().copy(shape);
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at.flat()), 4));
  g.setAttribute('aNumber', new THREE.InstancedBufferAttribute(new Float32Array(at.map((_, i) => i)), 1));
  g.instanceCount = at.length;
  return g;
};

/** `floor(x, y)` tells how deep the shell is at that spot. */
export function layPebbles(globals, site, page, own, tint, floor) {
  const values = { uPage: own.uPage, uGlass: { value: new THREE.Color(...tint) }, uHot: { value: [0, 0, 0, 0, 0] }, uLines: { value: [0, 0, 0] }, uLaid: { value: 1 }, uAge: { value: 99 }, uDots: { value: 22 } };
  const ball = new THREE.SphereGeometry(1, 40, 20), small = new THREE.SphereGeometry(1, 20, 14);
  const tags = new THREE.Mesh(instanced(ball, page.tags.map((t) => [t.x, t.y, floor(t.x, t.y), t.half])), stuff(globals, site, { ...glass, own: values }));
  const pearls = new THREE.Mesh(instanced(small, page.rows.map((r) => [r.x, r.y, floor(r.x, r.y) + .006, .0125])), stuff(globals, site, { ...bead, own: values }));
  const N = 90, dots = new THREE.BufferGeometry();
  dots.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  dots.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(N * 4).map(() => Math.random()), 4));
  const bubbles = new THREE.Points(dots, stuff(globals, site, { ...air, own: values, ...CLEAR }));
  bubbles.renderOrder = 5;
  const all = [tags, pearls, bubbles];
  all.forEach((m) => (m.frustumCulled = false));
  return { all, values };
}
export { HIGH };
