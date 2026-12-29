// The titles, carved out of pearl. They stand on the reef and rise out of it letter by letter.
import * as THREE from 'three';
import { stuff } from './water.js';

const vertex = /* glsl */ `
attribute vec2 uv1;
varying float vHigh, vDeep, vLetter;
uniform vec3 uLines[2]; uniform float uRise, uTime; // per line: x, y, size
void main() {
  vec3 l = uv.x < .5 ? uLines[0] : uLines[1];
  float t = clamp(uRise * 2.1 - uv1.x * 1.1, 0., 1.), e = 1. - pow(1. - t, 3.);
  vec3 p = position * l.z * vec3(1., e, e); p.xy += l.xy;
  p.y -= (1. - e) * (.10 + l.z); p.z -= (1. - e) * .10;
  p.y += sin(uTime * .9 + uv1.x * 9.) * .0022;
  vHigh = position.y; vDeep = position.z; vLetter = uv1.x;
  stand(p, normal);
}
`;
const fragment = /* glsl */ `
varying float vHigh, vDeep, vLetter;
uniform vec3 uSkin; uniform float uShine;
void main() {
  vec3 N = normalize(vNormalW), V = normalize(cameraPosition - vWorld), a = textureLod(uNoise, vWorld.xy * .9, 2.).rgb;
  vec3 n = normalize(N + (a - .5) * .10);
  float face = clamp(dot(n, V), 0., 1.), front = smoothstep(-.02, .01, vDeep), net = dance(vWorld);
  vec3 skin = pearl(face * .8, a.r * 1.3 + vHigh * .22 + vLetter * .5) * mix(vec3(1.), uSkin, .5), sky = water(reflect(-V, n));
  float sun = max(0., dot(N, SUN)), side = max(0., dot(N, normalize(vec3(.55, .25, .8))));
  vec3 body = mix(vec3(.92, .90, .82), vec3(.62) + .42 * skin, .42);
  vec3 c = body * (vec3(.10, .24, .36) + vec3(.92, .98, 1.) * (.95 * sun + .52 * side) + net * 1.2 * (.3 + sun));
  c += sky * (.10 + .7 * pow(1. - face, 3.)) * (.6 + skin * .7);
  c *= mix(vec3(.10, .20, .24) + .25 * skin, vec3(1.), front);        // the flanks are dark pearl
  c *= .62 + .38 * smoothstep(-.05, .45, vHigh);                      // less light near the ground
  c += body * vec3(1., .93, .8) * lamp(vWorld) * .75 + body * glow(vWorld, N) * 1.4;
  c += skin * uShine * .5;
  gl_FragColor = vec4(haze(c, vDepth), 1.);
}
`;

export function makeTitle(globals, site, geometry, own) {
  const uLines = { value: [new THREE.Vector3(), new THREE.Vector3()] };
  const mesh = new THREE.Mesh(geometry, stuff(globals, site, { vertex, fragment, own: { ...own, uLines } }));
  geometry.computeBoundingBox();
  const wide = [0, 0], p = geometry.attributes.position, row = geometry.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const r = row.getX(i) > .5 ? 1 : 0;
    wide[r] = Math.max(wide[r], p.getX(i));
  }
  mesh.frustumCulled = false;
  /** Sets both lines above each other, `x` is their middle, `y` the ground, never wider than `room`. */
  const lay = (x, y, room, tall, left) => {
    const size = wide.map((w) => (w ? Math.min(tall, room / w) : 0));
    uLines.value[1].set(x - (wide[1] * size[1]) / 2, y, size[1]);
    uLines.value[0].set(left ?? x - (wide[0] * size[0]) / 2, y + (size[1] ? size[1] * 1.26 : 0), size[0]);
    return y + size[1] * 1.26 + size[0]; // how high it reaches
  };
  return { mesh, lay, single: !wide[1] };
}
