// The small reefs the treasures stand on: the same rocks and corals as at the entrance, so that they belong together.
import * as THREE from 'three';
import { stuff } from './water.js';
import { reefs } from './reefs.js';

const vertex = /* glsl */ `
attribute vec2 aUvOffset;
varying vec2 vSkin; varying float vHigh;
uniform float uSway, uTime;
void main() {
  vSkin = uv + aUvOffset; vHigh = position.y;
  vec4 p = instanceMatrix * vec4(position, 1.);
  mat3 m = mat3(instanceMatrix); vec3 n = normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]));
  float t = uTime * 1.3 + p.x * 2.1 + p.z * 1.7;
  p.xyz += uSway * position.y * vec3(sin(t), 0., cos(t * .8)) * length(m[1]) * .10;
  stand(p.xyz, m * n);
}
`;
const fragment = /* glsl */ `
varying vec2 vSkin; varying float vHigh;
uniform sampler2D uPicture; uniform float uTint, uSway;
float lay(float a, float b) { return a < .5 ? 2. * a * b : 1. - 2. * (1. - a) * (1. - b); }
void main() {
  vec3 c = texture2D(uPicture, vSkin).rgb, over = vec3(.0212, .5841, .9734), N = normalize(vNormalW), V = normalize(cameraPosition - vWorld);
  if (!gl_FrontFacing) N = -N;
  c = mix(c, vec3(lay(c.r, over.r), lay(c.g, over.g), lay(c.b, over.b)), uTint) * 1.2; // the colour of the reef at the entrance
  float up = N.y * .5 + .5, sun = max(0., dot(N, SUN));
  c *= mix(.30 + .55 * up * up, .72 + .28 * up, uSway) + sun * (.35 + 2.6 * dance(vWorld)); // here the light has a direction
  if (uSway > 0.) c *= .55 + .45 * smoothstep(0., .035, vHigh);
  c += pow(1. - abs(dot(N, V)), 3.) * vec3(.01, .06, .10);
  c += c * (glow(vWorld, N) * 3.2 + vec3(1.5, 1.35, 1.1) * lamp(vWorld)) + glow(vWorld, N) * .06;
  gl_FragColor = vec4(haze(c, vDepth), 1.);
}
`;

const KINDS = { rock: ['rock', .64, 0], coral1: ['coral', .55, 1], coral2: ['coral', .55, 1], coral3: ['coral', .55, 1] };

export function makeReef(globals, site, models, textures, number) {
  const group = new THREE.Group(), o = new THREE.Object3D();
  for (const [kind, list] of Object.entries(reefs[number])) {
    const [picture, tint, sway] = KINDS[kind], n = list.length / 9;
    let geometry;
    models[kind].scene.traverse((m) => { if (m.isMesh && !geometry) geometry = m.geometry.clone(); });
    const shift = new Float32Array(n * 2), mesh = new THREE.InstancedMesh(geometry, stuff(globals, site, { vertex, fragment, own: { uPicture: { value: textures[picture] }, uTint: { value: tint }, uSway: { value: sway } }, side: sway ? THREE.DoubleSide : THREE.FrontSide }), n);
    mesh.renderOrder = sway ? -1 : -2;
    for (let i = 0; i < n; i++) {
      const [x, y, z, s, rx, ry, rz, tall, skin] = list.slice(i * 9, i * 9 + 9);
      o.position.set(x, y, z);
      o.rotation.set(rx, ry, rz);
      o.scale.set(s, s * tall, s);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      shift[i * 2] = skin;
    }
    geometry.setAttribute('aUvOffset', new THREE.InstancedBufferAttribute(shift, 2));
    mesh.frustumCulled = false; // the whole place comes and goes at once
    group.add(mesh);
  }
  return group;
}
