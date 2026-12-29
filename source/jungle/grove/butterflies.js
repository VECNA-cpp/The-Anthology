import * as THREE from 'three';
import { AIR, SAP, SPARK, air } from './shared.js';
import { slope } from './film.js';
import { MIRROR_LAYER } from './grove.js';

/** One side of a butterfly, painted: amber cells between dark veins, white freckles along the hem. */
function paintWing() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  x.scale(S, S);
  const fore = new Path2D('M0.02 0.50 C0.10 0.34 0.42 0.06 0.86 0.03 C0.97 0.03 0.98 0.10 0.95 0.18 C0.88 0.34 0.78 0.44 0.66 0.52 C0.46 0.58 0.20 0.56 0.02 0.52 Z');
  const hind = new Path2D('M0.02 0.50 C0.22 0.50 0.46 0.52 0.62 0.60 C0.72 0.68 0.70 0.82 0.60 0.90 C0.50 0.97 0.38 0.96 0.28 0.88 C0.14 0.77 0.05 0.64 0.02 0.52 Z');
  const paint = (shape, veins, root) => {
    x.save();
    x.fillStyle = '#160d08'; x.fill(shape); x.clip(shape);
    const g = x.createRadialGradient(root[0], root[1], 0.02, root[0], root[1], root[2]);
    g.addColorStop(0, '#7a3207'); g.addColorStop(0.35, '#c4580c'); g.addColorStop(0.72, '#e88a1c'); g.addColorStop(0.9, '#c65f10'); g.addColorStop(1, '#2a1408');
    x.save();
    x.translate(root[3], root[4]); x.scale(0.86, 0.84); x.translate(-root[3], -root[4]);
    x.fillStyle = g; x.fill(shape);
    x.restore();
    x.strokeStyle = '#1a0e07'; x.lineCap = 'round';
    for (const [w, d] of veins) { x.lineWidth = w; x.stroke(new Path2D(d)); }
    x.restore();
  };
  paint(hind, [[0.016, 'M0.02 0.51 C0.2 0.6 0.4 0.66 0.68 0.68'], [0.014, 'M0.1 0.56 C0.28 0.68 0.44 0.76 0.66 0.82'], [0.014, 'M0.1 0.57 C0.24 0.72 0.36 0.82 0.52 0.93'], [0.014, 'M0.08 0.57 C0.18 0.72 0.26 0.80 0.36 0.93'], [0.012, 'M0.30 0.60 C0.34 0.66 0.34 0.70 0.28 0.72']], [0.08, 0.52, 0.66, 0.24, 0.66]);
  paint(fore, [[0.020, 'M0.02 0.50 C0.2 0.36 0.45 0.16 0.9 0.06'], [0.014, 'M0.1 0.46 C0.34 0.36 0.56 0.26 0.92 0.16'], [0.014, 'M0.1 0.48 C0.36 0.42 0.58 0.36 0.84 0.30'], [0.014, 'M0.1 0.50 C0.34 0.48 0.54 0.46 0.74 0.44'], [0.014, 'M0.42 0.24 C0.48 0.32 0.48 0.40 0.42 0.46'], [0.060, 'M0.60 0.10 C0.68 0.16 0.70 0.20 0.72 0.28']], [0.06, 0.48, 0.84, 0.30, 0.42]);
  let s = 5;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#efe6d2';
  const dots = (path, n, r) => path.forEach(([x0, y0, x1, y1]) => { for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; x.beginPath(); x.arc(x0 + (x1 - x0) * t + (rnd() - 0.5) * 0.008, y0 + (y1 - y0) * t + (rnd() - 0.5) * 0.008, r * (0.7 + rnd() * 0.6), 0, 7); x.fill(); } });
  dots([[0.90, 0.07, 0.925, 0.17], [0.925, 0.17, 0.72, 0.46]], 6, 0.0085);
  dots([[0.66, 0.66, 0.63, 0.84], [0.63, 0.84, 0.40, 0.925]], 6, 0.0080);
  dots([[0.66, 0.12, 0.76, 0.24]], 3, 0.016);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false; t.anisotropy = 4;
  return t;
}

const COUNT = 9;
const V = () => new THREE.Vector3();
/** They sleep on the roots with slow wings, take off when the light or a wave of sap comes near, and find a new place. */
export class Butterflies {
  /** `finish`: they are drawn into the finished picture, at full sharpness, because nothing here moves as fast as a wing. */
  constructor(perches, common, solidAt, finish) {
    this.solidAt = solidAt;
    this.perches = perches; // per shot: [x, y, z, nx, ny, nz]
    this.shot = 0;
    const g = new THREE.InstancedBufferGeometry(), pos = [], uv = [], index = [], side = [];
    for (const s of [-1, 1]) { // each wing is a little fan, so it can bend while it beats
      const b = pos.length / 3, n = 5;
      for (let i = 0; i <= n; i++) for (const v of [0, 1]) { pos.push((i / n) * 0.062, 0.034 - v * 0.066, 0); uv.push(0.02 + (i / n) * 0.96, 0.02 + v * 0.96); side.push(s); }
      for (let i = 0; i < n; i++) index.push(b + i * 2, b + i * 2 + 1, b + i * 2 + 2, b + i * 2 + 2, b + i * 2 + 1, b + i * 2 + 3);
    }
    const b = pos.length / 3; // the body
    for (let i = 0; i <= 6; i++) for (let k = 0; k < 5; k++) { const t = i / 6, r = 0.0034 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)) * (t < 0.35 ? 1.25 : 0.8), a = (k / 5) * 6.283; pos.push(Math.cos(a) * r, 0.020 - t * 0.046, Math.sin(a) * r); uv.push(0, 0); side.push(0); }
    for (let i = 0; i < 6; i++) for (let k = 0; k < 5; k++) { const p = b + i * 5 + k, q = b + i * 5 + ((k + 1) % 5); index.push(p, p + 5, q, q, p + 5, q + 5); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
    g.setIndex(index);
    this.data = new Float32Array(COUNT * 12);
    const buffer = (this.buffer = new THREE.InstancedInterleavedBuffer(this.data, 12).setUsage(THREE.DynamicDrawUsage));
    ['aAt', 'aHead', 'aBack'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
    g.instanceCount = COUNT;
    const wing = { value: paintWing() };
    // In the air each one is drawn twice: first the wings, then a soft seam around them, so their edge never looks cut with scissors.
    const SEAM = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
    const paint = (crisp, seam) => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { ...common, uWing: wing, ...(crisp ? finish.crispUniforms : {}) }, defines: { ...(crisp && { CRISP: 1 }), ...(seam && { SEAM: 1 }) }, side: THREE.DoubleSide, ...(seam && SEAM),
      vertexShader: /* glsl */ `
        uniform vec3 uEye; in float aSide; in vec4 aAt, aHead, aBack; out vec2 vUv; out vec3 vN, vP; out float vBody;
        void main() {
          float size = aAt.w * (1.0 + 0.11 * clamp(distance(aAt.xyz, uEye) - 2.0, 0.0, 9.0)); // far away they would be lost
          vec3 y = aHead.xyz, z = aBack.xyz, x = cross(y, z), p = position * size, n = vec3(0.0, 0.0, 1.0);
          vBody = 1.0 - abs(aSide);
          if (aSide != 0.0) { float a = aHead.w + (position.x / 0.062) * aBack.w; p = vec3(cos(a) * position.x * aSide, position.y, sin(a) * position.x) * size; n = vec3(-sin(a) * aSide, 0.0, cos(a)); }
          else n = normalize(vec3(position.x, 0.0, position.z) + 1e-5);
          vP = aAt.xyz + x * p.x + y * p.y + z * p.z; vN = x * n.x + y * n.y + z * n.z; vUv = uv;
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${AIR} ${SAP} ${SPARK}
        uniform sampler2D uWing;
        #ifdef CRISP
          uniform sampler2D uDepth; uniform vec2 uFull, uRange;
        #endif
        in vec2 vUv; in vec3 vN, vP; in float vBody; out vec4 color;
        void main() {
          vec4 t = vBody > 0.5 ? vec4(0.05, 0.04, 0.03, 1.0) : texture(uWing, vUv);
          // Small in the distance, the dark veins would flicker: let the colour win.
          float fine = smoothstep(0.05, 0.16, length(fwidth(vUv))) * (1.0 - vBody);
          float cut = mix(0.5, 0.3, fine);
          #ifdef SEAM
            float cover = 1.0 - (cut - t.a) / clamp(fwidth(t.a), 0.02, cut);
            if (t.a >= cut || cover <= 0.0 || vBody > 0.5) discard;
          #else
            if (t.a < cut) discard;
          #endif
          t.rgb = mix(t.rgb / max(t.a, 0.3), vec3(0.82, 0.42, 0.10), fine * 0.7);
          #ifdef CRISP
            // The finished picture has no depth of its own: ask the smaller one whether something stands in front.
            if (uRange.x / (uRange.y - (texture(uDepth, gl_FragCoord.xy / uFull).r * 2.0 - 1.0)) < 1.0 / gl_FragCoord.w - 0.035) discard;
          #endif
          vec3 c = vBody > 0.5 ? t.rgb : t.rgb * t.rgb, view = vP - uEye; float d = length(view); view /= d;
          vec3 n = normalize(vN); n *= dot(n, view) < 0.0 ? 1.0 : -1.0;
          c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.80) * vec3(0.78, 1.06, 1.0);
          float s = dot(n, TO_SUN); vec3 sun = sunPatch(vP) * 1.6;
          vec3 lit = c * (vec3(0.42, 0.52, 0.40) * uSky * (0.6 + 0.4 * n.z) + vec3(1.0, 0.8, 0.5) * sun * (max(s, 0.0) + 0.55 * max(-s, 0.0)));
          lit += c * (sparkLight(vP, n, 0.3, 0.0) + sparkLight(vP, -n, 0.2, 0.0) * 0.6) * 1.4;
          lit += c * vec3(1.5, 0.95, 0.45) * max(uSap - 0.4, 0.0); // when the whole tree glows, so do they
          float k = clearness(vP, d); color = vec4(lit * k + airLight(view) * (1.0 - k), d);
          #ifdef SEAM
            color = vec4(color.rgb * cover, cover);
          #endif
        }`,
    });
    this.mesh = new THREE.Mesh(g, paint(false)); // in the water
    this.mesh.layers.set(MIRROR_LAYER);
    this.mesh.renderOrder = 1;
    this.crisp = new THREE.Mesh(g, paint(true)); // in the air
    this.mesh.frustumCulled = this.crisp.frustumCulled = false;
    const seam = new THREE.Mesh(g, paint(true, true));
    seam.frustumCulled = false;
    finish.crisp.add(this.crisp, seam);
    this.all = Array.from({ length: COUNT }, (_, i) => ({ at: V(), v: V(), head: V(), back: V(), goal: V(), rest: true, wait: 0, seed: i * 1.7, beat: 0, angle: 1, size: 1.25 + ((i * 37) % 10) * 0.045, home: null, fear: 0 }));
    this.all.forEach((b, i) => this.sit(b, this.pick(i % perches.length, i)));
  }

  pick(shot, n = Math.floor(Math.random() * 99)) { const list = this.perches[shot]; return list.length ? list[n % list.length] : [0, 0, 1, 0, 0, 1]; }

  sit(b, p) {
    b.home = p; b.rest = true; b.wait = 5 + Math.random() * 9;
    b.back.set(p[3], p[4], p[5]);
    b.at.set(p[0], p[1], p[2]).addScaledVector(b.back, 0.006);
    if (b.head.lengthSq() < 0.1) b.head.set(Math.sin(b.seed * 3), Math.cos(b.seed * 3), 0);
    b.head.addScaledVector(b.back, -b.head.dot(b.back)).normalize();
    b.v.set(0, 0, 0);
  }

  rise(b, from) {
    b.rest = false;
    b.wait = 3.5 + Math.random() * 6;
    b.fear = 1;
    b.v.copy(b.back).multiplyScalar(0.9).add(tmp.set(Math.random() - 0.5, Math.random() - 0.5, 0.4));
    if (from) b.v.addScaledVector(tmp.copy(b.at).sub(from).setZ(0).normalize(), 0.7);
  }

  /** The whole tree is awake: all of them rise and circle the light for a while. */
  dance(seconds) {
    this.dancing = seconds;
    this.all.forEach((b) => { if (b.rest) this.rise(b); b.wait = seconds + Math.random() * 5; });
  }

  /** `wave` = { point, age } of the last call of the sap, `spark` the living light. */
  update(dt, spark, shot, waves, cold) {
    if (cold !== this.cold) { this.cold = cold; if (cold) this.all.forEach((b) => { if (b.rest) this.rise(b); }); }
    if (shot !== this.shot) { this.shot = shot; this.all.forEach((b, i) => { if (i % 3 !== 2) { if (b.rest) this.rise(b); b.wait = 1.5 + Math.random() * 4; b.home = this.pick(shot); } }); }
    const t = air.uTime.value;
    this.dancing = Math.max(0, (this.dancing || 0) - dt);
    const ring = Math.min(1, this.dancing);
    this.all.forEach((b, i) => {
      if (b.rest) {
        b.wait -= dt;
        const near = b.at.distanceTo(spark.at);
        const startled = (near < 0.42 && spark.speed.length() > 0.25) || waves.some((w) => { const age = t - w.w; return age < 3 && Math.abs(b.at.distanceTo(tmp.set(w.x, w.y, w.z)) - age * 3) < 0.35; });
        if (startled) this.rise(b, spark.at);
        else if (b.wait < 0 && Math.random() < dt * 0.05) this.rise(b);
        const open = 0.95 + 0.50 * Math.sin(t * (0.7 + 0.1 * (i % 4)) + b.seed * 5); // wings open and close as if breathing
        b.angle += (open - b.angle) * Math.min(1, dt * 5);
        b.bend = 0.05;
      } else {
        b.wait -= dt;
        b.fear *= Math.exp(-dt * 0.8);
        const home = b.wait < 0;
        if (this.cold) { b.goal.set(b.at.x * 1.02 + Math.sin(b.seed * 9) * 0.5, b.at.y + 0.6, 14); b.wait = 1 + Math.random() * 4; } else // too cold for them: up and away through the crown
        if (home) b.goal.set(b.home[0] + b.home[3] * 0.05, b.home[1] + b.home[4] * 0.05, b.home[2] + b.home[5] * 0.05);
        else b.goal.copy(spark.at).add(tmp.set(Math.sin(t * 0.9 + b.seed * 4) * 0.75, Math.cos(t * 0.7 + b.seed * 6) * 0.75, 0.28 + 0.32 * Math.sin(t * 1.3 + b.seed)));
        if (ring && !home && !this.cold) b.goal.lerp(tmp.set(Math.cos(t * 1.1 + i * 0.7), Math.sin(t * 1.1 + i * 0.7), 0.35 + 0.13 * i - 0.5).multiplyScalar(0.62 + 0.05 * i).add(spark.at), ring);
        tmp.copy(b.goal).sub(b.at);
        const far = tmp.length();
        if (home && far < 0.10) { this.sit(b, b.home); if (Math.random() < 0.5) b.home = this.pick(shot); return this.write(b, i); }
        // Butterflies never fly straight.
        const flit = Math.min(1, far * 2) * (1 + b.fear);
        tmp.multiplyScalar(Math.min(2.4, 0.9 + far * 0.9) / Math.max(far, 0.01)).add(tmp2.set(Math.sin(t * 5.1 + b.seed * 9), Math.sin(t * 4.3 + b.seed * 5), Math.sin(t * 7.7 + b.seed * 3) * 1.1).multiplyScalar(0.55 * flit)).sub(b.v);
        b.v.addScaledVector(tmp, Math.min(1, dt * 4.2));
        const gap = this.solidAt(b.at);
        if (gap < 0.16 && !(home && far < 0.5)) b.v.addScaledVector(slope(this.solidAt, b.at, tmp), (0.16 - gap) * 40 * dt * 5);
        b.at.addScaledVector(b.v, dt);
        b.at.z = Math.max(b.at.z, 0.06);
        b.beat += dt * (46 + 22 * b.fear + 8 * Math.sin(t * 1.9 + b.seed));
        const glide = Math.max(0, Math.sin(t * 1.4 + b.seed * 7)) ** 6;
        b.angle += (0.28 + Math.sin(b.beat) * 1.05 * (1 - glide * 0.85) - b.angle) * Math.min(1, dt * 60);
        b.bend = -Math.cos(b.beat) * 0.35 * (1 - glide);
        const turn = Math.min(1, dt * 7);
        b.head.lerp(tmp.copy(b.v).setZ(b.v.z * 0.4).normalize(), turn).normalize();
        b.back.lerp(tmp2.set(-b.v.x * 0.12, -b.v.y * 0.12, 1).normalize(), turn);
        b.back.addScaledVector(b.head, -b.back.dot(b.head)).normalize();
      }
      this.write(b, i);
    });
    this.buffer.needsUpdate = true;
  }

  write(b, i) {
    const d = this.data, o = i * 12;
    d[o] = b.at.x; d[o + 1] = b.at.y; d[o + 2] = b.at.z; d[o + 3] = b.size * (this.cold ? Math.min(1, Math.max(0, (9 - b.at.z) / 2)) : 1);
    d[o + 4] = b.head.x; d[o + 5] = b.head.y; d[o + 6] = b.head.z; d[o + 7] = b.angle;
    d[o + 8] = b.back.x; d[o + 9] = b.back.y; d[o + 10] = b.back.z; d[o + 11] = b.bend || 0;
  }
}
const tmp = V(), tmp2 = V();
