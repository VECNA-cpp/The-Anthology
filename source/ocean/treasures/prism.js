// Prism AI: a cluster of rock crystal. Every ray that meets it is followed through the stone, from facet to facet, and where it
// leaves it falls apart into its colours. A beam from above goes in white and comes out as a rainbow.
import * as THREE from 'three';
import { stuff, CLEAR } from './water.js';

const SIDES = 18;
/** The stone as eighteen cuts: x, y, z = where the cut faces, w = how far from the middle. */
function cuts() {
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - .5, out = [];
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + rnd() * .10; out.push(new THREE.Vector4(Math.cos(a), 0, Math.sin(a), .235 + rnd() * .05)); }
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + rnd() * .10, t = .84 + rnd() * .12; out.push(new THREE.Vector4(Math.cos(a) * Math.sin(t), s * Math.cos(t), Math.sin(a) * Math.sin(t), (s > 0 ? .69 : .66) + rnd() * .05)); }
  return out;
}
/** Its faces: every corner is where three cuts meet, if no other cut takes it away. */
function solid(planes) {
  const place = [], normal = [], m = new THREE.Matrix3(), corner = planes.map(() => []);
  for (let a = 0; a < SIDES; a++) for (let b = a + 1; b < SIDES; b++) for (let c = b + 1; c < SIDES; c++) {
    const [A, B, C] = [planes[a], planes[b], planes[c]];
    m.set(A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z);
    if (Math.abs(m.determinant()) < 1e-4) continue;
    const p = new THREE.Vector3(A.w, B.w, C.w).applyMatrix3(m.invert());
    if (planes.every((q) => q.x * p.x + q.y * p.y + q.z * p.z < q.w + 1e-5)) for (const k of [a, b, c]) corner[k].push(p);
  }
  planes.forEach((q, k) => {
    const list = corner[k];
    if (list.length < 3) return;
    const n = new THREE.Vector3(q.x, q.y, q.z), mid = list.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(list.length), u = list[0].clone().sub(mid).normalize(), v = n.clone().cross(u);
    const turn = (p) => Math.atan2(p.clone().sub(mid).dot(v), p.clone().sub(mid).dot(u));
    list.sort((p, r) => turn(p) - turn(r));
    for (let i = 1; i < list.length - 1; i++) for (const p of [list[0], list[i], list[i + 1]]) { place.push(p.x, p.y, p.z); normal.push(n.x, n.y, n.z); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}

const stone = {
  vertex: /* glsl */ `
varying vec3 vIn, vEye; varying mat3 vTurn; varying float vWhich;
void main() {
  mat4 m = modelMatrix * instanceMatrix; vIn = position; vTurn = mat3(m); float k = length(vTurn[0]); vTurn /= k; vWhich = float(gl_InstanceID);
  vec4 w = m * vec4(position, 1.); vWorld = w.xyz; vEye = (vWorld - cameraPosition) * vTurn; vNormalW = vTurn * normal; vec4 v = viewMatrix * w; vDepth = -v.z; gl_Position = projectionMatrix * v;
}`,
  fragment: /* glsl */ `
varying vec3 vIn, vEye; varying mat3 vTurn; varying float vWhich;
uniform vec4 uCuts[${SIDES}]; uniform float uFlash, uOpen;
// What a ray sees that has left the stone: the sea, the nets of light, and two far lamps that give it fire.
vec3 around(vec3 d) {
  vec3 c = mix(vec3(.004, .055, .24), vec3(.010, .20, .58), smoothstep(-.8, .15, d.y)); c = mix(c, vec3(.16, .72, 1.05), smoothstep(.05, .9, d.y));
  float n = texture2D(uCaustics, d.xz / (abs(d.y) + .55) * .42 + uTime * .006).r; c += vec3(.55, .90, 1.) * n * n * (.35 + smoothstep(-.1, .8, d.y)) * 1.7;
  c += vec3(1., .55, .72) * 1.9 * pow(max(0., dot(d, normalize(vec3(.75, .18, .55)))), 14.); c += vec3(.50, .55, 1.) * 1.5 * pow(max(0., dot(d, normalize(vec3(-.70, -.25, .62)))), 12.);
  c += vec3(1., .80, .50) * 1.2 * pow(max(0., dot(d, normalize(vec3(.30, -.75, -.35)))), 10.);
  return c + vec3(1., .97, .92) * (2.6 * pow(max(0., dot(d, normalize(vec3(-.25, .55, -.80)))), 40.) + 1.3 * pow(max(0., dot(d, SUN)), 8.));
}
void main() {
  vec3 eye = normalize(vEye), n = normalize(vNormalW) * vTurn, p = vIn, d = refract(eye, n, 1. / 1.52);
  float face = max(0., dot(-eye, n)), f0 = .045 + .955 * pow(1. - face, 5.); vec3 c = vec3(0.); float way = 0., left = 1., edge = 0.;
  for (int k = 0; k < 4; k++) {
    float t = 9., t2 = 9.; vec3 m = vec3(0., 1., 0.);
    for (int i = 0; i < ${SIDES}; i++) { float q = dot(uCuts[i].xyz, d); if (q > 1e-4) { float s = (uCuts[i].w - dot(uCuts[i].xyz, p)) / q; if (s < t) { t2 = t; t = max(s, 0.); m = uCuts[i].xyz; } else if (s < t2) t2 = s; } }
    p += d * t; way += t; edge += left * smoothstep(.016, .002, t2 - t);
    vec3 a = refract(d, -m, 1.50), b = refract(d, -m, 1.535), e = refract(d, -m, 1.575);
    float out_ = dot(a, a) > 0. ? 1. - pow(1. - max(0., dot(a, m)), 4.) : 0.;
    if (out_ > 0.) { vec3 s = vec3(around(vTurn * a).r, dot(b, b) > 0. ? around(vTurn * b).g : 0., dot(e, e) > 0. ? around(vTurn * e).b : 0.); c += s * out_ * left; left *= 1. - out_; }
    if (left < .06) break;
    d = reflect(d, m);
  }
  c += left * vec3(.05, .16, .24);
  c *= exp(-way * vec3(.34, .10, .06)) * 1.12;                                              // the longer the way, the bluer
  c += edge * vec3(.60, .88, 1.) * .30;
  float cloud = textureLod(uNoise, vIn.xy * 2.1 + vIn.z + vWhich * .37, 1.).r; c = mix(c, vec3(.40, .74, .92) * (.45 + .75 * max(0., (vTurn * n).y * .5 + .5)), smoothstep(.0, -.6, vIn.y) * (.15 + .45 * cloud)); // milky at the foot
  c = c * (1. - f0) + around(reflect(normalize(vWorld - cameraPosition), vTurn * n)) * f0;
  c += vec3(1., .95, .9) * uFlash * .5 * (.4 + edge) + c * lamp(vWorld) * .8;
  gl_FragColor = vec4(haze(c, vDepth), 1.);
}`,
};
const light = {
  vertex: /* glsl */ `varying vec2 vOn; void main() { vOn = uv; stand(position, vec3(0., 0., 1.)); }`,
  fragment: /* glsl */ `
varying vec2 vOn; uniform float uOpen, uFlash, uKind;
vec3 rainbow(float x) { // the colours in their true order, none of them dirty
  vec3 c = clamp(vec3(1.5 - abs(4. * x - .62), 1.5 - abs(4. * x - 1.75), 1.5 - abs(4. * x - 3.05)), 0., 1.); c.r += .42 * smoothstep(.80, 1., x); return c * c * (3. - 2. * c); }
void main() {
  float s = vOn.y, x = vOn.x, dust = .72 + .5 * textureLod(uNoise, vWorld.xy * .55 + vec2(uTime * .008, -uTime * .012), 1.).r; vec3 c;
  float mote = smoothstep(.86, .97, textureLod(uNoise, vWorld.xy * 2.3 + vec2(-uTime * .010, uTime * .016), 0.).g);
  if (uKind < .5) { float b = exp(-pow((x - .5) * 5.2, 2.)); c = vec3(.86, .97, 1.) * b * smoothstep(1., .35, s) * (.34 + .5 * mote); }
  else { float side = smoothstep(0., .10, x) * smoothstep(1., .90, x), fine = .82 + .18 * sin(x * 90. + textureLod(uNoise, vec2(x * 2., uTime * .02), 2.).r * 9.); c = rainbow(x) * side * fine * smoothstep(0., .04, s) * pow(1. - s, 1.25) * (.62 + .8 * mote); }
  gl_FragColor = veil(c * dust * uOpen * (1. + 1.6 * uFlash), 0., vDepth);
}`,
};

export function makePrism({ globals, site, models, side }) {
  const planes = cuts(), own = { uCuts: { value: planes }, uFlash: { value: 0 }, uOpen: { value: 1 } }, object = new THREE.Group(), body = new THREE.Group(), o = new THREE.Object3D();
  // one large stone, and smaller ones that lean away from it
  const list = [[0, .06, 0, .62, 0, 0], [.13, -.14, .10, .34, .75, -.62], [-.14, -.12, .07, .38, -.55, .58], [.03, -.17, .19, .27, 1.05, .05], [.17, -.10, -.10, .40, -.60, -.52], [-.12, -.14, -.13, .33, -.75, .45], [.07, -.19, -.17, .25, -1.1, -.2], [-.05, -.21, .17, .20, .95, .55], [.22, -.20, .03, .20, .15, -1.05], [-.22, -.19, .0, .22, .1, 1.0]];
  const mesh = new THREE.InstancedMesh(solid(planes), stuff(globals, site, { ...stone, own }), list.length);
  list.forEach(([x, y, z, s, rx, rz], i) => { o.position.set(x, y, z); o.rotation.set(rx, i * 1.3, rz); o.scale.setScalar(s); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
  mesh.frustumCulled = false;
  body.add(mesh);
  // the beam and the rainbow lie behind the stone
  const fan = (wide0, wide1, long) => { const g = new THREE.PlaneGeometry(1, 1, 24, 12), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const s = p.getY(i) + .5; p.setXYZ(i, p.getX(i) * (wide0 + (wide1 - wide0) * s), s * long, 0); } return g; };
  const beam = new THREE.Mesh(fan(.07, .13, 1.7), stuff(globals, site, { ...light, own: { ...own, uKind: { value: 0 } }, ...CLEAR })), bow = new THREE.Mesh(fan(.05, 1, 1.9), stuff(globals, site, { ...light, own: { ...own, uKind: { value: 1 } }, ...CLEAR }));
  beam.renderOrder = bow.renderOrder = 2;
  beam.frustumCulled = bow.frustumCulled = false;
  beam.position.z = -.12; bow.position.z = -.42; body.position.y = -.03;
  object.add(body, beam, bow);
  site.uGlowColor.value.setRGB(.55, .62, .95);
  let turn = 0, spin = 0, flash = 0, lean = 0, wide = 1;
  return {
    object,
    poke() { flash = 1; spin += 5; },
    update({ time, dt, scroll, x, y, open }) {
      flash *= Math.exp(-dt * 2);
      spin += (scroll * 22 - spin) * (1 - Math.exp(-dt * 1.6));
      turn += (spin + .16) * dt;
      body.rotation.set(.10 - y * .16, turn, .14 * side + Math.sin(time * .33) * .03, 'ZXY');
      body.scale.setScalar(.84);
      // the rainbow follows the mouse: it swings, and opens wider
      lean += (x * .42 - lean) * (1 - Math.exp(-dt * 3));
      wide += (1 + y * .35 + Math.sin(turn * 2) * .10 - wide) * (1 - Math.exp(-dt * 3));
      beam.rotation.z = .46 * -side + lean * .12;
      bow.rotation.z = (-1.98 * -side) + lean * .55 + Math.sin(time * .23) * .03;
      bow.scale.x = Math.max(.35, wide) * (1 + flash * .5) * -side;
      own.uFlash.value = flash;
      own.uOpen.value = open;
    },
  };
}
