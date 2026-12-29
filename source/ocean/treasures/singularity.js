// The Singularity AI: a black pearl so heavy that light bends round it. The paths of the light are worked out once, as they
// really run around a black hole; every dot of the picture then only looks up where its ray meets the ring.
import * as THREE from 'three';
import { stuff, CLEAR } from './water.js';

const B = 384, F = 256, TURN = Math.PI * 3;
/** For every ray (how far it would miss the middle) and every angle along its way: 1 / distance from the middle. */
function bend() {
  const data = new Uint16Array(B * F), h = TURN / (F - 1);
  for (let i = 0; i < B; i++) {
    const s = (i + .5) / B, b = (6 * s) / (1 - s);
    let u = 0, v = 1 / Math.max(b, 1e-3), end = 0;
    for (let k = 0; k < F; k++) {
      data[k * B + i] = THREE.DataUtils.toHalfFloat(end || Math.max(u, 0));
      if (end) continue;
      const n = 6, d = h / n;
      for (let j = 0; j < n && !end; j++) {
        const f = (x) => 3 * x * x - x, k1 = f(u), k2 = f(u + v * d * .5), k3 = f(u + v * d * .5 + k1 * d * d * .25), k4 = f(u + v * d + k2 * d * d * .5);
        u += d * v + (d * d / 6) * (k1 + k2 + k3);
        v += (d / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
        if (u > .5) end = 1; // fallen in
        else if (u < 0) end = -1; // away for good
      }
    }
  }
  const t = new THREE.DataTexture(data, B, F, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const vertex = /* glsl */ `
varying vec2 vAt; uniform float uSize;
void main() { // always turned towards the eye
  vAt = position.xy; vec3 c = modelMatrix[3].xyz, o = normalize(cameraPosition - c), r = normalize(cross(vec3(0., 1., 0.), o)), u = cross(o, r);
  float k = length(modelMatrix[0].xyz) * uSize; vWorld = c + (r * position.x + u * position.y) * k; vNormalW = o;
  vec4 m = viewMatrix * vec4(vWorld, 1.); vDepth = -m.z; gl_Position = projectionMatrix * m;
}
`;
const fragment = /* glsl */ `
varying vec2 vAt;
uniform sampler2D uBend; uniform vec3 uAxis; uniform float uFeed, uOpen;
const float WIDE = 23.;
float ray(float b, float a) { return texture2D(uBend, vec2(b / (b + 6.), a / ${TURN.toFixed(5)})).r; }
// The ring at one point: r = distance, p = where on the ring. A swarm of tiny lights, faster the closer.
vec4 ring(vec3 p, float r, vec3 o) {
  float a = smoothstep(5.6, 7.4, r) * (1. - smoothstep(12., 20.5, r)); if (a <= 0.) return vec4(0.);
  vec3 x = normalize(cross(uAxis, vec3(.3, .1, .9))), y = cross(uAxis, x);
  float t = atan(dot(p, y), dot(p, x)) / 6.2832, w = 3.1 / pow(r, 1.5), c = 0., g = 0.;
  for (int i = 0; i < 2; i++) { // two layers take turns, so that the swirl never winds up
    float k = fract(uTime * .11 + float(i) * .5), q = t - k * w * 8.; vec2 at = vec2(q * 3., r * .055 + float(i) * .37);
    float n = textureLod(uNoise, at, 1.).r * .65 + textureLod(uNoise, at * vec2(3., 2.7) + .2, 0.).g * .5, z = 1. - abs(2. * k - 1.);
    c += n * z; g += smoothstep(.80, .98, textureLod(uNoise, at * vec2(6., 9.), 0.).b) * z;
  }
  c = smoothstep(.22, .92, c); vec3 run = normalize(cross(uAxis, p));
  float swift = pow(1. + .52 * dot(run, o) * sqrt(6. / r), 3.);     // what comes towards us shines brighter
  float heat = smoothstep(17., 6., r);
  vec3 hue = mix(vec3(.85, .16, .03), vec3(1., .52, .14), smoothstep(0., .55, heat)); hue = mix(hue, vec3(1., .84, .56), smoothstep(.45, 1., heat));
  float s = a * swift * (.08 + 1.05 * c * c + .9 * g) * (.55 + 1.05 * heat) * uFeed;
  return vec4(hue * s, clamp(a * (.18 + .9 * c) * .85, 0., 1.));
}
void main() {
  float b = length(vAt) * WIDE; if (b > WIDE) discard;
  vec3 o = vNormalW, r = normalize(cross(vec3(0., 1., 0.), o)), u = cross(o, r), e = normalize(r * vAt.x + u * vAt.y);
  float no = dot(uAxis, o), ne = dot(uAxis, e), a = atan(-no, ne); if (a < 0.) a += 3.14159;
  vec4 sum = vec4(0.); float soft = 1. - smoothstep(.80, 1., b / WIDE);
  for (int i = 0; i < 3; i++) { // the ring as one sees it: from above, bent over the top, and once around
    float way = a + float(i) * 3.14159; if (way > ${(TURN - 0.05).toFixed(4)}) break;
    float q = ray(b, way); if (q < 0.) break; if (q > .3) break;
    if (q > .03) { vec3 p = cos(way) * o + sin(way) * e; vec4 c = ring(p, 1. / q, o); sum += c * vec4(vec3(i == 2 ? 1.6 : 1.), 1.) * (1. - sum.a); }
  }
  // the pearl itself
  float hole = 1. - smoothstep(5.02, 5.22, b);
  vec3 n = normalize(e * (b / 5.2) + o * sqrt(max(0., 1. - b * b / 27.)));
  vec3 skin = pearl(max(0., dot(n, o)), .3 + .4 * textureLod(uNoise, vAt * .7, 3.).r);
  vec3 dark = vec3(.002, .004, .010) + water(reflect(-o, n)) * skin * .10 + skin * pow(1. - max(0., dot(n, o)), 3.) * .10;
  sum.rgb += dark * hole * (1. - sum.a); sum.a += hole * (1. - sum.a);
  float near = exp(-pow((b - 5.45) * 2.4, 2.));
  sum.rgb += vec3(1., .82, .55) * near * .55 * uFeed;                                                   // the last light that still gets away
  sum.rgb += vec3(1., .45, .12) * exp(-b * .20) * .16 * uFeed * soft;
  gl_FragColor = veil(sum.rgb, sum.a, vDepth) * vec4(vec3(1.), 1.) * uOpen;
}
`;
// Loose lights that are drawn in, round and round.
const dust = {
  vertex: /* glsl */ `
attribute vec4 aSeed; varying float vLit; uniform vec3 uAxis, uPull; uniform float uTime, uFeed, uDots, uOpen;
void main() {
  float vHide; float life = fract(aSeed.x + uTime * (.030 + .030 * aSeed.y)), r = mix(1.28, .30, pow(life, 1.6)), w = aSeed.z * 6.2832 + 5.5 * pow(life, 1.3) / r + uTime * .15;
  vec3 x = normalize(cross(uAxis, vec3(.3, .1, .9))), y = cross(uAxis, x), p = (x * cos(w) + y * sin(w)) * r + uAxis * (aSeed.w - .5) * .42 * r * r;
  vec3 c = modelMatrix[3].xyz; vec4 q = vec4(c + p * length(modelMatrix[0].xyz), 1.);
  vec3 o = normalize(cameraPosition - c), s = q.xyz - c; float ahead = dot(s, o); s -= o * ahead; if (ahead < 0.) vHide = smoothstep(.235, .27, length(s) / length(modelMatrix[0].xyz)); else vHide = 1.;
  vec3 d = uPull - q.xyz; q.xyz += d * .55 * exp(-dot(d, d) * 9.); // the cursor pulls at them
  vLit = vHide * smoothstep(0., .15, life) * smoothstep(1., .88, life) * uOpen * (.5 + uFeed * .5);
  vWorld = q.xyz; vNormalW = vec3(0.); vec4 m = viewMatrix * q; vDepth = -m.z; gl_Position = projectionMatrix * m; gl_PointSize = uDots * (.5 + 1.1 * aSeed.y * aSeed.y) / vDepth;
}`,
  fragment: /* glsl */ `
varying float vLit;
void main() { float d = length(gl_PointCoord - .5) * 2., a = exp(-d * d * 5.) - .01; if (a <= 0.) discard; gl_FragColor = veil(mix(vec3(1., .55, .2), vec3(1., .9, .7), a) * a * vLit, 0., vDepth); }`,
};

export function makeSingularity({ globals, site }) {
  const own = { uBend: { value: bend() }, uAxis: { value: new THREE.Vector3() }, uFeed: { value: 1 }, uOpen: { value: 1 }, uSize: { value: 1 }, uPull: { value: new THREE.Vector3(0, 0, 99) }, uDots: { value: 22 } };
  const object = new THREE.Group(), body = new THREE.Group();
  const pearl = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), stuff(globals, site, { vertex, fragment, own, ...CLEAR }));
  pearl.renderOrder = 3;
  const N = 420, seeds = new Float32Array(N * 4).map(() => Math.random()), cloud = new THREE.BufferGeometry();
  cloud.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  cloud.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const lights = new THREE.Points(cloud, stuff(globals, site, { ...dust, own, ...CLEAR }));
  lights.renderOrder = 4;
  pearl.frustumCulled = lights.frustumCulled = false;
  body.scale.setScalar(.70);
  body.add(pearl, lights);
  object.add(body);
  site.uGlowColor.value.setRGB(1, .5, .16);
  let feed = 1, fall = 0;
  return {
    object,
    poke() { fall = 1; },
    update({ time, dt, scroll, x, y, open, point }) {
      fall *= Math.exp(-dt * 1.4);
      const goal = 1 + Math.min(1.2, Math.abs(scroll) * 22) + 2.2 * fall * (1 - fall) * 2;
      feed += (goal - feed) * (1 - Math.exp(-dt * 5));
      own.uFeed.value = feed;
      own.uOpen.value = open;
      own.uAxis.value.set(-.20 + x * .38 + Math.sin(time * .21) * .05, 1, .20 + y * .34 + Math.sin(time * .17) * .05).normalize();
      body.scale.setScalar(.70 * (1 - .22 * Math.sin(Math.min(1, fall) * Math.PI) * fall));
      own.uPull.value.copy(point);
    },
    resize(dots) { own.uDots.value = dots; },
  };
}
