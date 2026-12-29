import * as THREE from 'three';
import { AIR, air } from './shared.js';
import { FRAME, get, MIRROR_LAYER, ROOT } from './grove.js';

const V = (...a) => new THREE.Vector3(...a);
// Drawn in a small window of their own (finish.js, fine): where in the whole picture is this dot, and does anything stand before it?
const HIDE = `uniform sampler2D uDepth; uniform vec2 uRange; uniform vec4 uCrop;
  void hide(float near) { if (uRange.x / (uRange.y - (texture(uDepth, uCrop.xy + gl_FragCoord.xy * uCrop.zw).r * 2.0 - 1.0)) < 1.0 / gl_FragCoord.w - near) discard; }`;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const HOME = V(1.75, -1.75, -0.07), FACING = -1.28; // it stands in the shallows before the dark roots, looking towards the spring
const AWAY = [HOME, V(0.75, -2.05, 0.42), V(-1.7, -1.75, 1.35), V(-4.6, 0.6, 2.6), V(-6.5, 4.6, 3.7), V(-7.2, 9.0, 4.4), V(-5.6, 15.5, 5.6), V(-4.0, 24, 7.5)];
const BACK = [V(14, 9.5, 6.4), V(9.6, 4.2, 4.6), V(6.0, 0.2, 2.8), V(3.6, -1.45, 1.25), V(2.35, -1.75, 0.35), HOME];

// Four poses modelled in Blender (v2/egret.py), all with the same points: standing, wings up, spread, down.
const POSE = /* glsl */ `
in vec4 p0, p1, p2, p3, n0, n1, n2, n3, kind;
// fly: 0 stands, 1 flies; beat: where in the stroke; the hand of the wing follows the arm a moment later
vec4 pose(float fly, float beat, float power, out vec3 n) {
  float s = cos(beat - kind.z * 0.95) * power + (1.0 - power) * 0.06, u = max(s, 0.0), d = max(-s, 0.0), m = 1.0 - u - d;
  vec4 w = vec4(1.0 - fly, vec3(u, m, d) * fly);
  n = n0.xyz * w.x + n1.xyz * w.y + n2.xyz * w.z + n3.xyz * w.w;
  vec4 p = p0 * w.x + p1 * w.y + p2 * w.z + p3 * w.w;
  return vec4((p.xyz * 2.0 - 1.0) * REACH, p.w);
}`;
const PAINT = /* glsl */ `
in vec3 vP, vN; in vec2 vUv; in vec4 vKind; in float vOpen;
vec3 paint(vec3 view) {
  vec3 n = normalize(vN + vec3(0.0, 1e-4, 2e-4)); if (dot(n, view) > 0.0) n = -n;
  int k = int(vKind.x * 255.0 / 60.0 + 0.5);
  vec3 c = k == 0 ? vec3(0.80, 0.80, 0.75) : k == 1 ? mix(vec3(0.74, 0.40, 0.05), vec3(0.62, 0.26, 0.03), vUv.y) : k == 2 ? vec3(0.004) : vec3(0.020, 0.019, 0.017);
  if (vKind.w > 0.5) c *= 0.93 + 0.07 * smoothstep(0.02, 0.10, abs(vUv.x - 0.5)) - 0.05 * sin(vUv.x * 90.0) * step(0.0, 1.0); // shaft and barbs
  vec3 sun = sunPatch(vP); float l = dot(n, TO_SUN), thin = vKind.w * 0.55; // light falls through a wing
  float open = sqrt(max(vOpen, 0.0)); vec3 sky = vec3(0.66, 0.72, 0.60) * uSky * (0.55 + 0.75 * (0.5 + 0.5 * n.z)) * (0.30 + 0.70 * open) + vec3(0.10, 0.15, 0.05) * uSky * max(-n.z, 0.0);
  vec3 lit = c * (sky * 0.95 + vec3(1.0, 0.82, 0.52) * 1.35 * sun * (max(l, 0.0) * open + max(-l, 0.0) * thin));
  if (k == 2) lit += vec3(0.5) * pow(max(dot(reflect(view, n), normalize(vec3(-0.4, -0.3, 0.9))), 0.0), 40.0);
  return lit;
}`;

/** White egrets. One stands in the shallows and leaves when somebody comes too close; the others cross the forest far behind. */
export class Egrets {
  static async load() {
    const [meta, blob] = await Promise.all([fetch(`${ROOT}egret.json`).then((r) => r.json()), get(`${ROOT}egret.bin`, () => {})]);
    return { meta, data: await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() };
  }

  constructor({ meta, data }, finish, count = 9) {
    const view = (T, [at, n]) => new T(data, at, n), reach = meta.reach.toFixed(3);
    const dress = (g) => {
      meta.poses.forEach((p, i) => { g.setAttribute(`p${i}`, new THREE.BufferAttribute(view(Uint16Array, p.pos), 4, true)); g.setAttribute(`n${i}`, new THREE.BufferAttribute(view(Int8Array, p.nor), 4, true)); });
      g.setAttribute('uv', new THREE.BufferAttribute(view(Uint16Array, meta.uv), 2, true));
      g.setAttribute('kind', new THREE.BufferAttribute(view(Uint8Array, meta.kind), 4, true));
      g.setIndex(new THREE.BufferAttribute(view(Uint16Array, meta.idx), 1));
      return g;
    };
    const crisp = {};
    // ── the one at the water
    this.own = { uAt: { value: new THREE.Matrix4() }, uFly: { value: 0 }, uBeat: { value: 0 }, uPower: { value: 1 }, uHead: { value: new THREE.Vector2() } };
    const solo = (inWater) => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...air, ...finish.crispUniforms, ...this.own }, ...(inWater ? {} : crisp),
      vertexShader: /* glsl */ `
        #define REACH ${reach}
        ${AIR} ${POSE} uniform mat4 uAt; uniform float uFly, uBeat, uPower; uniform vec2 uHead; out vec3 vP, vN; out vec2 vUv; out vec4 vKind; out float vOpen;
        void main() {
          vec3 n; vec4 p = pose(uFly, uBeat, uPower, n);
          float h = kind.y * kind.y * uHead.x, c = cos(h), s = sin(h); vec2 q = p.xy - vec2(0.0, 0.085); // it looks around
          p.xy = mix(p.xy, vec2(q.x * c - q.y * s, q.x * s + q.y * c) + vec2(0.0, 0.085), 1.0 - uFly); n.xy = vec2(n.x * c - n.y * s, n.x * s + n.y * c);
          p.yz += vec2(0.05, -0.03) * uHead.y * kind.y * (1.0 - uFly);
          vP = (uAt * vec4(p.xyz, 1.0)).xyz; vN = mat3(uAt) * n; vUv = uv; vKind = kind; vOpen = p.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragmentShader: `${AIR} ${inWater ? '' : HIDE} ${FRAME} ${PAINT} void main() { ${inWater ? 'if (vP.z < 0.0) discard;' : 'if (vP.z < -0.004) discard; hide(0.10);'} vec3 view = vP - uEye; float d = length(view); view /= d; color = vec4(finish(paint(view), view, d), 1.0); }`,
    });
    const g = dress(new THREE.BufferGeometry());
    this.bird = new THREE.Mesh(g, solo(false));
    this.reflection = new THREE.Mesh(g, solo(true));
    this.reflection.layers.set(MIRROR_LAYER);
    // ── the flock
    const f = dress(new THREE.InstancedBufferGeometry()), seat = [];
    let seed = 31;
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < count; i++) { const k = Math.ceil(i / 2), s = i % 2 ? 1 : -1; seat.push(s * k * 1.15 + rnd() * 0.5, -k * 1.05 + rnd() * 0.7, (rnd() - 0.5) * 0.9, rnd() * 6.28); }
    f.setAttribute('seat', new THREE.InstancedBufferAttribute(new Float32Array(seat), 4));
    f.setDrawRange(0, meta.lean);
    f.instanceCount = count;
    this.flight = { value: new THREE.Vector4(0, 0, 0, -1) }; // from where, and for how long already
    this.flock = new THREE.Mesh(f, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...air, ...finish.crispUniforms, uFlight: this.flight }, ...crisp,
      vertexShader: /* glsl */ `
        #define REACH ${reach}
        ${AIR} ${POSE} uniform vec4 uFlight; in vec4 seat; out vec3 vP, vN; out vec2 vUv; out vec4 vKind; out float vOpen;
        void main() {
          float t = uFlight.w, rest = smoothstep(0.35, 0.75, sin(t * 0.55 + seat.w)); vec3 n; vec4 p = pose(1.0, t * 13.5 + seat.w + seat.y, 1.0 - 0.85 * rest, n);
          vec3 ahead = normalize(vec3(1.0, -0.28, 0.035)), side = normalize(vec3(ahead.y, -ahead.x, 0.0)), up = cross(side, ahead);
          vec3 c = uFlight.xyz + ahead * (t * 3.1 + seat.y) + side * seat.x * 0.62 + vec3(0.0, 0.0, seat.z + 0.35 * sin(t * 0.7 + seat.w) + 0.035 * cos(t * 13.5 + seat.w + seat.y + 2.4));
          p.z -= 0.56;
          vP = c + (side * p.x + ahead * p.y + up * p.z) * 1.05; vN = side * n.x + ahead * n.y + up * n.z; vUv = uv; vKind = kind; vOpen = p.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragmentShader: `${AIR} ${HIDE} ${FRAME} ${PAINT} void main() { hide(0.3); vec3 view = vP - uEye; float d = length(view); view /= d; color = vec4(finish(paint(view), view, d), 1.0); }`,
    }));
    for (const m of [this.bird, this.reflection, this.flock]) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 6; }
    this.fine = finish.fine;
    this.fine.scene.add(this.bird, this.flock);
    this.fine.scene.matrixWorldAutoUpdate = false;
    this.away = new THREE.CatmullRomCurve3(AWAY, false, 'centripetal'); this.back = new THREE.CatmullRomCurve3(BACK, false, 'centripetal');
    this.awayLong = this.away.getLength(); this.backLong = this.back.getLength();
    this.state = 'stand'; this.t = 0; this.beat = 0; this.glance = { x: 0, y: 0, to: 0, dip: 0, next: 2 };
    this.place(HOME, V(Math.sin(FACING), -Math.cos(FACING), 0), 0);
  }

  onLeave = () => {};
  onLand = () => {};

  /** Puts it there, looking along `ahead`, leaning into a curve by `bank`. */
  place(at, ahead, bank) {
    const y = ahead.clone().normalize(), x = V(y.y, -y.x, 0).normalize(), z = V().crossVectors(x, y), c = Math.cos(bank), s = Math.sin(bank), X = x.clone().multiplyScalar(c).addScaledVector(z, s), Z = z.clone().multiplyScalar(c).addScaledVector(x, -s);
    this.own.uAt.value.makeBasis(X, y, Z).setPosition(at);
  }

  fly() { if (this.flight.value.w < 0) this.flight.value.set(-19, 14.6 + Math.random() * 1.2, 4.4 + Math.random() * 0.8, 0); }

  show() { for (const o of [this.bird, this.reflection, this.flock]) o.visible = true; this.first = true; }

  scare() { if (this.state === 'stand') { this.state = 'leave'; this.t = 0; this.beat = 0; this.onLeave(HOME); } }

  /** Which part of the picture they are in. */
  window(camera) {
    const b = this.fine.box.set(9, 9, -9, -9), e = camera.projectionMatrix.elements;
    const add = (p, wide, high) => { const q = SPOT.copy(p).applyMatrix4(camera.matrixWorldInverse), z = -q.z; if (z < 0.6) return; const x = (q.x * e[0]) / z, y = (q.y * e[5]) / z, rx = (wide * e[0]) / z, ry = (high * e[5]) / z; b.x = Math.min(b.x, x - rx); b.y = Math.min(b.y, y - ry); b.z = Math.max(b.z, x + rx); b.w = Math.max(b.w, y + ry); };
    if (this.bird.visible) add(MID.set(0, 0, 0.52).applyMatrix4(this.own.uAt.value), 0.95, 0.95);
    const f = this.flight.value;
    if (this.flock.visible && f.w >= 0) add(MID.set(f.x + 0.963 * (f.w * 3.1 - 2.4), f.y - 0.27 * (f.w * 3.1 - 2.4), f.z + 0.034 * f.w * 3.1), 5.6, 1.9);
    this.fine.on = b.z > -1 && b.x < 1 && b.w > -1 && b.y < 1;
    this.fine.calm = this.state === 'stand' && !(this.flock.visible && f.w >= 0);
  }

  /** `spark`: the light of the visitor. `at`: where in the story we are. */
  update(dt, spark, at, awake) {
    const f = this.flight.value, o = this.own, g = this.glance;
    if (f.w >= 0) { f.w += dt; if (f.w > 15) f.w = -1; }
    if (!this.first) this.flock.visible = f.w >= 0;
    this.t += dt;
    const near = at < 0.75 || at > 5.25;
    if (this.state === 'stand') {
      const d = spark.at.distanceTo(CHEST), curious = spark.quiet < 3 && d < 3.2;
      g.next -= dt;
      if (g.next < 0) { g.next = 1.4 + Math.random() * 3.2; g.to = (Math.random() - 0.5) * 1.9; g.dip = Math.random() < 0.22 ? 1 : 0; }
      if (curious) { const a = Math.atan2(spark.at.x - HOME.x, -(spark.at.y - HOME.y)) - FACING; g.to = Math.max(-1.4, Math.min(1.4, a - Math.round(a / 6.2832) * 6.2832)); g.dip = 0; g.next = 1; }
      const k = 1 - Math.exp(-dt * (curious ? 7 : 4.5));
      g.x += (g.to - g.x) * k; g.y += (g.dip - g.y) * (1 - Math.exp(-dt * 2.5));
      o.uHead.value.set(g.x, g.y); o.uFly.value = 0;
      if (awake && near && spark.quiet < 0.5 && d < 0.85) this.scare();
    } else if (this.state === 'leave') {
      const go = Math.max(0, this.t - 0.16), s = 5.0 * (go - 0.75 * (1 - Math.exp(-go / 0.75))), u = Math.min(1, s / this.awayLong);
      this.beat += dt * (13 + 9 * Math.exp(-this.t * 0.9));
      o.uFly.value = smooth(0.02, 0.36, this.t); o.uPower.value = 0.80 + 0.35 * Math.exp(-this.t * 0.6);
      o.uHead.value.multiplyScalar(0.86);
      const p = this.away.getPointAt(u), q = this.away.getPointAt(Math.min(1, u + 0.02)), r = this.away.getPointAt(Math.min(1, u + 0.08)), v = q.clone().sub(p), w = r.sub(q);
      p.z += 0.045 * Math.cos(this.beat + 2.4) * o.uFly.value - Math.sin(Math.min(1, this.t / 0.16) * Math.PI) * 0.03; // it ducks, then every stroke lifts it
      const turn = smooth(0.05, 0.8, this.t); v.normalize(); v.z = v.z * 0.45 + 0.35 * Math.exp(-this.t * 1.6); v.lerp(START, 1 - turn);
      this.place(p.addScaledVector(DROP, 0), v, Math.max(-0.7, Math.min(0.7, (v.x * w.y - v.y * w.x) * -2.2)) * turn);
      if (u >= 1) { this.state = 'gone'; this.t = 0; }
    } else if (this.state === 'gone') {
      o.uAt.value.setPosition(0, 0, -50);
      if (this.t > 16 && awake && (!near || spark.at.distanceTo(CHEST) > 3.4 || spark.quiet > 4)) { this.state = 'land'; this.t = 0; }
    } else { // it comes back in a long glide
      const T = 5.4, u = 1 - (1 - Math.min(1, this.t / T)) ** 1.55, p = this.back.getPointAt(u), q = this.back.getPointAt(Math.min(1, u + 0.015)), v = q.clone().sub(p), end = smooth(0.80, 1, this.t / T);
      this.beat += dt * (9 + 9 * end);
      o.uPower.value = 0.25 + 0.75 * Math.max(smooth(0.70, 0.86, this.t / T), 0.8 * smooth(0.4, 0.7, Math.sin(this.t * 1.7)) * (1 - end));
      o.uFly.value = 1 - smooth(0.93, 1.05, this.t / T);
      if (v.lengthSq() < 1e-7) v.copy(START); v.normalize(); v.z = v.z * 0.4 + 0.45 * end; v.lerp(START, smooth(0.86, 1.02, this.t / T));
      this.place(p, v, 0);
      if (this.t > T * 1.05) { this.state = 'stand'; this.place(HOME, START, 0); this.onLand(HOME); g.next = 1; }
    }
    const shown = near && this.state !== 'gone';
    if (!this.first) { this.bird.visible = shown; this.reflection.visible = shown; }
    this.first = false;
  }
}
const START = V(Math.sin(FACING), -Math.cos(FACING), 0), CHEST = HOME.clone().add(V(0, 0, 0.62)), DROP = V(0, 0, 0), MID = V(), SPOT = V();
