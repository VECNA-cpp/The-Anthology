// Akantor Swarm: more than a thousand small fish that move as one great whale. Frightened they scatter, and find each other again.
import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { stuff } from './water.js';

const COUNT = 1900;
const vertex = /* glsl */ `
attribute vec3 aHome, aWay; attribute vec4 aSeed;
uniform float uTime, uBurst, uScare, uForm; uniform vec3 uFrom, uRay, uMid;
varying vec3 vHue; varying float vFlank, vEye;
vec3 whale(vec3 h, float t) { // the great body swims: a slow wave from head to tail
  float s = h.z + .1, k = smoothstep(.15, -.62, h.z); h.y += sin(t * 1.35 + s * 3.4) * (.018 + .085 * k * k); h.x += sin(t * .6 + s * 2.) * .012; return h;
}
void main() {
  float t = uTime, a = aSeed.x * 6.2832; vec3 home = whale(aHome, t);
  vec3 q = home + vec3(sin(t * (1.1 + aSeed.y) + a), cos(t * (.9 + aSeed.z) + a * 2.), sin(t * (1.3 + aSeed.w) + a * 3.)) * .0075; // nobody stands still
  vec3 way = normalize(whale(aHome + aWay * .03, t) - home + aWay * .015 + vec3(cos(a + t), sin(a * 2. + t * 1.1), 0.) * .004);
  // apart, each in its own direction and in a curve, and back
  vec3 off = normalize(aHome * vec3(2.2, 2.2, 1.) + (aSeed.xyz - .5) * .7); float b = uBurst * (.55 + .8 * aSeed.w), r = b * 2.4; vec3 to = off * b * .62; to.xz = mat2(cos(r), -sin(r), sin(r), cos(r)) * to.xz;
  q += to; way = normalize(way + off * uBurst * 3.);
  // the way out of the shell: one long stream
  float late = clamp(uForm * 1.9 - aSeed.y * .9, 0., 1.), e = late * late * (3. - 2. * late); vec3 stream = uMid + vec3(sin(a + late * 7.), cos(a * 1.7 + late * 6.), sin(a * 2.3)) * .16 * (.3 + late); vec3 was = q;
  q = mix(stream, q, e); way = normalize(mix(normalize(was - uMid + .001), way, smoothstep(.6, 1., late)));
  vec4 w = modelMatrix * vec4(q, 1.);
  // away from the cursor
  vec3 d = w.xyz - uFrom; d -= uRay * dot(d, uRay); float l = length(d) + 1e-4, f = uScare * exp(-l * l * 42.); w.xyz += d / l * f * .20 + uRay * f * (aSeed.y - .5) * .3;
  vec3 z = normalize(mat3(modelMatrix) * way + d / l * f * 2.2), x = normalize(cross(vec3(0., 1., 0.), z)), y = cross(z, x);
  float swing = sin(t * 13. * (1. + f + uBurst) + a) * .30, size = (.0170 + .008 * aSeed.z) * smoothstep(0., .15, late); vEye = step(1.5, aSeed.w); if (vEye > .5) size *= 1.9;
  vec3 p = position; p.x += swing * p.z * p.z * sign(-p.z) * .5; p *= size; vec3 v = x * p.x + y * p.y + z * p.z; vec3 n = normalize(x * normal.x + y * normal.y + z * normal.z);
  vWorld = w.xyz + v; vNormalW = n; vFlank = position.y; vHue = vec3(aSeed.x, aSeed.y, aHome.z); vec4 m = viewMatrix * vec4(vWorld, 1.); vDepth = -m.z; gl_Position = projectionMatrix * m;
}
`;
const fragment = /* glsl */ `
varying vec3 vHue; varying float vFlank, vEye;
void main() {
  vec3 N = normalize(vNormalW), V = normalize(cameraPosition - vWorld); if (dot(N, V) < 0.) N = -N;
  float up = N.y * .5 + .5, glint = pow(max(0., dot(reflect(-V, N), SUN)), 5.);
  vec3 c = mix(vec3(.52, .74, .84), vec3(.02, .10, .20), smoothstep(-.12, .30, vFlank));
  c = c * (vec3(.10, .24, .36) + vec3(.75, .92, 1.) * up * up) + vec3(.80, .97, 1.) * glint * 1.25;
  c += mix(vec3(.10, .85, .80), vec3(1., .70, .25), step(.86, vHue.x)) * (.07 + .62 * pow(.5 + .5 * sin(uTime * 1.5 + vHue.z * 7.5 + vHue.y * .9), 10.)); // they pass a light on to each other
  c = mix(c, vec3(1., .66, .18) * (.7 + .5 * up) + glint, vEye);
  c += c * glow(vWorld, N) * .5;
  gl_FragColor = vec4(haze(c, vDepth), 1.);
}
`;
/** A fish as simple as can be, nose towards +z: at this size nobody counts its scales. */
function fish() {
  const ring = [[.62, 0, 0], [.30, .15, .27], [-.05, .17, .32], [-.45, .07, .13]], place = [], index = [];
  ring.forEach(([z, x, y]) => place.push(x, 0, z, 0, y, z, -x, 0, z, 0, -y * .9, z));
  for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) { const a = r * 4 + k, b = r * 4 + ((k + 1) % 4); index.push(a, a + 4, b, b, a + 4, b + 4); }
  const n = place.length / 3;
  place.push(0, 0, -.42, 0, .34, -.95, 0, 0, -.76, 0, -.34, -.95);
  index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function makeSwarm({ globals, site, reef, side }) {
  let whale;
  reef.whale.scene.traverse((o) => { if (o.isMesh && !whale) whale = o; });
  const source = whale.geometry, box = new THREE.Box3().setFromBufferAttribute(source.attributes.position), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = new MeshSurfaceSampler(new THREE.Mesh(source)).setRandomGenerator(rnd).build(), p = new THREE.Vector3(), n = new THREE.Vector3(), home = new Float32Array(COUNT * 3), way = new Float32Array(COUNT * 3), seeds = new Float32Array(COUNT * 4), k = 1.30 / size.z, all = [];
  // spread evenly: of several places the one farthest from all others wins
  for (let i = 0; i < COUNT; i++) {
    let best, far = -1;
    for (let j = 0; j < 6; j++) {
      pick.sample(p, n);
      p.sub(mid).multiplyScalar(k);
      let near = 9;
      for (let m = Math.max(0, i - 330); m < i; m++) { const q = all[m], d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2; if (d < near) near = d; }
      if (near > far) { far = near; best = { x: p.x, y: p.y, z: p.z, n: n.clone() }; }
    }
    all.push(best);
    const t = new THREE.Vector3(0, 0, 1).addScaledVector(best.n, -best.n.z).add(new THREE.Vector3(0, 0, .25)).normalize(); // along the skin, towards the head
    home.set([best.x, best.y, best.z], i * 3);
    way.set([t.x, t.y, t.z], i * 3);
    seeds.set([rnd(), rnd(), rnd(), rnd()], i * 4);
  }
  const g = new THREE.InstancedBufferGeometry().copy(fish());
  g.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 3));
  g.setAttribute('aWay', new THREE.InstancedBufferAttribute(way, 3));
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  g.instanceCount = COUNT;
  const own = { uBurst: { value: 0 }, uScare: { value: 0 }, uForm: { value: 1 }, uFrom: { value: new THREE.Vector3() }, uRay: { value: new THREE.Vector3(0, 0, -1) }, uMid: { value: new THREE.Vector3(-1.5 * side, -.2, .1) } };
  const mesh = new THREE.Mesh(g, stuff(globals, site, { vertex, fragment, own, side: THREE.DoubleSide })), object = new THREE.Group();
  mesh.frustumCulled = false;
  object.add(mesh);
  site.uGlowColor.value.setRGB(.12, .75, .8);
  let burst = 0, scare = 0, t = 9;
  return {
    object, home, whole: true, // it comes out of the shell by itself
    poke() { t = 0; },
    update({ time, dt, open, x, y, ray, near }) {
      t += dt;
      const goal = t < 3.4 ? Math.sin(Math.min(1, t / .55) * Math.PI / 2) * (1 - THREE.MathUtils.smoothstep(t, .8, 3.4)) : 0;
      burst += (goal - burst) * (1 - Math.exp(-dt * 9));
      scare += (near - scare) * (1 - Math.exp(-dt * (near > scare ? 7 : 1.6)));
      own.uBurst.value = burst;
      own.uScare.value = scare;
      own.uFrom.value.lerp(ray.origin, 1);
      own.uRay.value.copy(ray.direction);
      own.uForm.value = open;
      mesh.rotation.set(.05 - y * .10, (-1.22 + x * .22 + Math.sin(time * .19) * .16) * side, .04 * Math.sin(time * .31));
    },
  };
}
