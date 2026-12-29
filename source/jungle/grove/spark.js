import * as THREE from 'three';
import { AIR, air } from './shared.js';
import { slope } from './film.js';
import { MIRROR_LAYER } from './grove.js';

const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
const COUNT = 520;
// The light itself and its dust are drawn into the finished picture at full sharpness (see finish.crisp). That one keeps the distance in its fourth channel: leave it alone.
const SHARP = { ...ADD, blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthTest: false };
export const HIDE = `uniform sampler2D uDepth; uniform vec2 uFull, uRange;
  void hide(float near) { if (uRange.x / (uRange.y - (texture(uDepth, gl_FragCoord.xy / uFull).r * 2.0 - 1.0)) < 1.0 / gl_FragCoord.w - near) discard; }`;

/** Golden dust. Every grain is thrown once and then finds its own way; the graphics card does the flying. */
export class Dust {
  constructor(pixels, finish) {
    this.from = new Float32Array(COUNT * 4).fill(-100);
    this.move = new Float32Array(COUNT * 4);
    this.kind = new Float32Array(COUNT * 2);
    this.next = 0;
    const g = (this.geometry = new THREE.BufferGeometry());
    g.setAttribute('position', (this.aFrom = new THREE.BufferAttribute(this.from, 4).setUsage(THREE.DynamicDrawUsage)));
    g.setAttribute('aMove', (this.aMove = new THREE.BufferAttribute(this.move, 4).setUsage(THREE.DynamicDrawUsage)));
    g.setAttribute('aKind', (this.aKind = new THREE.BufferAttribute(this.kind, 2).setUsage(THREE.DynamicDrawUsage)));
    const paint = (crisp) => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { ...air, uPixels: crisp ? finish.fullPixels : pixels, ...(crisp ? finish.crispUniforms : {}) }, ...(crisp ? SHARP : ADD),
      vertexShader: /* glsl */ `
        ${AIR}
        uniform float uPixels; in vec4 aMove; in vec2 aKind; out float vPower;
        void main() {
          vec4 from = vec4(position, 0.0);
          float age = uTime - aKind.y, t = age / max(aMove.w, 0.01);
          // aKind.x > 0: a seed that sinks and sways. Otherwise a spark that is thrown and hangs in the air.
          float size = abs(aKind.x), seed = fract(position.x * 7.13 + position.y * 3.7 + aKind.y * 1.9) * 6.283;
          vec3 p = position + (aKind.x > 0.0 ? aMove.xyz * age + vec3(sin(age * 1.3 + seed), cos(age * 1.1 + seed * 1.7), 0.0) * 0.16 * min(age, 1.0)
            : aMove.xyz * (1.0 - exp(-age * 2.2)) / 2.2 + vec3(sin(age * 1.9 + seed), cos(age * 2.3 + seed), 0.6) * 0.05 * age);
          float alive = step(0.0, t) * step(t, 1.0);
          vPower = alive * (aKind.x > 0.0 ? smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.9, t) : (1.0 - t) * (1.0 - t)) * (0.65 + 0.35 * sin(uTime * 7.0 + seed * 9.0));
          vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.0);
          float s = size * uPixels / max(c.w, 0.3);
          vPower *= min(1.0, s * s * 0.16) * exp(-max(c.w - 9.0, 0.0) * uFog);
          gl_PointSize = alive * clamp(s, 2.5, 40.0);
          gl_Position = alive > 0.0 ? c : vec4(0.0, 0.0, 9.0, 1.0);
        }`,
      fragmentShader: `${crisp ? HIDE : ''} in float vPower; out vec4 color; void main() { ${crisp ? 'hide(0.05);' : ''} vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; color = vec4((vec3(1.0, 0.55, 0.16) * exp(-r * 4.0) * 1.6 + vec3(1.0, 0.85, 0.55) * exp(-r * 22.0) * 5.0) * vPower * (1.0 - r), 1.0); }`,
    });
    g.attributes.position.itemSize = 4;
    this.points = new THREE.Points(g, paint(false)); // in the water
    this.points.layers.set(MIRROR_LAYER);
    this.crisp = new THREE.Points(g, paint(true)); // in the air
    this.points.frustumCulled = this.crisp.frustumCulled = false;
    this.points.renderOrder = this.crisp.renderOrder = 9;
    finish.crisp.add(this.crisp);
  }

  throw(p, v, life, size, delay = 0) {
    const i = this.next, o = i * 4;
    this.next = (i + 1) % COUNT;
    this.from[o] = p.x; this.from[o + 1] = p.y; this.from[o + 2] = p.z;
    this.move[o] = v.x; this.move[o + 1] = v.y; this.move[o + 2] = v.z; this.move[o + 3] = life;
    this.kind[i * 2] = size; this.kind[i * 2 + 1] = air.uTime.value + delay;
    this.dirty = true;
  }

  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    this.aFrom.needsUpdate = this.aMove.needsUpdate = this.aKind.needsUpdate = true;
  }
}

/** The living light. It follows the cursor through the forest: around roots, behind leaves, down to the water. */
export class Spark {
  constructor(film, solidAt, dust, pixels, finish) {
    Object.assign(this, { film, solidAt, dust });
    this.at = new THREE.Vector3(0.2, -1.2, 0.9);
    this.speed = new THREE.Vector3();
    this.goal = this.at.clone();
    this.power = 0;
    this.trail = 0;
    this.quiet = 99; // seconds since the cursor last moved
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    const paint = (crisp) => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { ...air, uPixels: crisp ? finish.fullPixels : pixels, ...(crisp ? finish.crispUniforms : {}) }, ...(crisp ? SHARP : ADD),
      vertexShader: `${AIR} uniform vec4 uSpark; uniform float uPixels; out float vP; void main() { vec4 c = projectionMatrix * viewMatrix * vec4(uSpark.xyz, 1.0); vP = uSpark.w * (0.85 + 0.15 * sin(uTime * 9.0) * sin(uTime * 5.3)); gl_PointSize = clamp(0.34 * uPixels / max(c.w, 0.3), 14.0, 260.0); gl_Position = c; }`,
      fragmentShader: `${crisp ? HIDE : ''} in float vP; out vec4 color; void main() { ${crisp ? 'hide(0.12);' : ''} vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q); if (r > 1.0) discard; float f = 1.0 - r; color = vec4((vec3(1.0, 0.50, 0.13) * exp(-r * 6.5) * 0.9 + vec3(1.0, 0.80, 0.46) * exp(-r * r * 160.0) * 14.0) * vP * f, 1.0); }`,
    });
    this.mesh = new THREE.Points(g, paint(false)); // in the water
    this.mesh.layers.set(MIRROR_LAYER);
    this.crisp = new THREE.Points(g, paint(true)); // in the air
    this.mesh.frustumCulled = this.crisp.frustumCulled = false;
    this.mesh.renderOrder = this.crisp.renderOrder = 10;
    finish.crisp.add(this.crisp);
  }

  /** Where a line of sight meets something solid, or the water. */
  reach(from, dir, limit = 13) {
    const p = hit.position;
    let t = 0.5;
    hit.kind = 'air';
    for (let i = 0; i < 60 && t < limit; i++) {
      p.copy(from).addScaledVector(dir, t);
      if (p.z < 0.01 && dir.z < 0) { t = -from.z / dir.z; p.copy(from).addScaledVector(dir, t); hit.kind = this.solidAt(p) < 0.02 ? 'solid' : 'water'; break; }
      const d = this.solidAt(p);
      if (d < 0.05) { hit.kind = 'solid'; break; }
      t += Math.max(0.05, d * 0.85);
    }
    hit.distance = Math.min(t, limit);
    return hit;
  }

  update(dt, ray, awake) {
    this.quiet += dt;
    const word = this.words && this.quiet < 6 ? this.words.under(ray) : null; // it flies round the letters too, and never through a leaf
    if (this.words) this.words.over = word ? word.leaf : null;
    const t = air.uTime.value, { film, at, speed, goal } = this, far = film.subject;
    if (this.quiet < 6) {
      const h = this.reach(ray.origin, ray.direction, far + 2.5);
      goal.copy(ray.origin).addScaledVector(ray.direction, Math.max(0.9, h.kind === 'air' ? Math.min(h.distance, far) : h.distance - 0.42));
      if (word && word.distance < h.distance + 0.3) goal.copy(ray.origin).addScaledVector(ray.direction, word.distance - (word.leaf ? 0.30 : 0.26));
      if (h.kind === 'water') goal.z += 0.16;
      this.over = h.kind;
    } else { // left alone, it wanders among the roots by itself
      const a = t * 0.33, c = film.eye;
      goal.copy(c).addScaledVector(film.line, Math.min(far, 6.5) * (0.74 + 0.10 * Math.sin(a * 1.7))).addScaledVector(film.right, Math.sin(a) * far * 0.20 + Math.sin(a * 2.3) * 0.2).addScaledVector(film.up, (Math.cos(a * 1.3) * 0.10 - 0.05) * far);
      goal.z = Math.max(goal.z, 0.25);
      this.over = 'air';
    }
    goal.x += Math.sin(t * 2.1) * 0.035; goal.y += Math.cos(t * 1.7) * 0.035; goal.z += Math.sin(t * 2.9) * 0.030;
    const w = this.quiet < 6 ? 6.2 : 1.7;
    pull.copy(goal).sub(at).multiplyScalar(w * w).addScaledVector(speed, -1.7 * w);
    const near = this.solidAt(at);
    if (near < 0.26) pull.addScaledVector(slope(this.solidAt, at, normal), (0.26 - near) * 190);
    speed.addScaledVector(pull, dt).clampLength(0, 9);
    at.addScaledVector(speed, dt);
    at.z = Math.max(at.z, 0.06);
    this.power += ((awake ? 1 : 0) - this.power) * (1 - Math.exp(-dt * 1.6));
    air.uSpark.value.set(at.x, at.y, at.z, this.power * (0.92 + 0.08 * Math.sin(t * 6.1)) * Math.min(1.9, 0.75 + far * 0.09));
    air.uSparkMove.value.copy(speed).clampLength(0, 1.5);
    // It sheds a little dust when it hurries.
    this.trail += (speed.length() * 9 + 2.5) * dt * this.power;
    while (this.trail > 1) {
      this.trail -= 1;
      push.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.35).addScaledVector(speed, 0.12);
      this.dust.throw(at, push, 0.7 + Math.random() * 1.5, -(0.010 + Math.random() * 0.012) * (0.7 + far * 0.06));
    }
  }
}

/** The glow the light leaves in the damp air. It creeps round whatever stands in front, so the light is never lost behind a root. */
export function createHalo(distance) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { ...air, uDistance: distance }, ...ADD, depthTest: false, side: THREE.DoubleSide,
    vertexShader: `${AIR} uniform vec4 uSpark; out vec2 vQ; out vec4 vClip; out float vFar;
      void main() {
        vec4 c = viewMatrix * vec4(uSpark.xyz, 1.0); vFar = length(c.xyz); vQ = position.xy;
        c.xy += position.xy * (0.55 + 0.10 * vFar); vClip = gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: `uniform vec4 uSpark; uniform sampler2D uDistance; in vec2 vQ; in vec4 vClip; in float vFar; out vec4 color;
  // Four distances at once, prepared by finish.js: a single look would flicker with every leaf that moves.
  float free(vec2 uv, float d, float a, float b) { return dot(smoothstep(vec4(a), vec4(b), texture(uDistance, uv) - d), vec4(0.25)); }
      void main() {
        float r = length(vQ), a = exp(-r * 4.2) * max(1.0 - r, 0.0);
        a *= 0.30 + 0.70 * free(vClip.xy / vClip.w * 0.5 + 0.5, vFar, -0.7, 0.15);
        color = vec4(vec3(1.0, 0.56, 0.18) * a * uSpark.w * 0.62, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}
const hit = { position: new THREE.Vector3(), kind: 'air', distance: 0 }, pull = new THREE.Vector3(), normal = new THREE.Vector3(), push = new THREE.Vector3();
