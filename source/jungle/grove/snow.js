import * as THREE from 'three';
import { AIR, air } from './shared.js';
import { HIDE } from './spark.js';

const COUNT = 2600, BOX = 12, HIGH = 8;

/** The first snow. The flakes live in a box of air that travels with the visitor; whatever leaves it on one side comes back on the other. */
export class Snow {
  constructor(finish) {
    const g = (this.geometry = new THREE.InstancedBufferGeometry()), seed = new Float32Array(COUNT * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    this.rush = { value: new THREE.Vector3() }; // how far the camera moves while the shutter is open
    this.amount = { value: 0 };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { ...air, ...finish.crispUniforms, uRush: this.rush, uAmount: this.amount, uDrop: (this.drop = { value: 0 }), uAhead: (this.ahead = { value: new THREE.Vector3() }) },
      transparent: true, side: THREE.DoubleSide, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: /* glsl */ `
        ${AIR} uniform vec2 uFull; uniform vec3 uRush, uAhead; uniform float uAmount, uDrop; in vec4 seed; out vec2 vAt; out float vLight; out float vSharp;
        void main() {
          const vec3 box = vec3(${BOX}.0, ${BOX}.0, ${HIGH}.0);
          float heavy = 0.6 + 0.8 * seed.w, t = uTime * (0.5 + 0.4 * seed.x) + seed.y * 40.0;
          vec3 p = seed.xyz * box + vec3(0.12 * uTime, 0.05 * uTime, -uDrop * heavy) + vec3(sin(t), cos(t * 0.8), 0.0) * 0.22;
          vec3 middle = uEye + uAhead; // the box stands in front of the lens
          p = middle + mod(p - middle + box * 0.5, box) - box * 0.5;
          vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(p + uRush + vec3(0.0, 0.0, 0.011 * heavy), 1.0);
          b.z = min(b.z, -0.05);
          vec4 q = projectionMatrix * a; vec4 r = projectionMatrix * b;
          vec2 way = (r.xy / r.w - q.xy / max(q.w, 0.05)) * uFull * 0.5; float far = length(way); // dots it moves while the shutter is open
          float near = max(-a.z, 0.05), size = (0.0045 + 0.0085 * seed.w * seed.w) * projectionMatrix[1][1] * uFull.y * 0.5 / near, soft = 1.0 + 2.6 * exp(-near * 1.1); // very close ones are out of focus
          size = max(size, 0.85) * soft;
          vec2 along = far > 0.5 ? way / far : vec2(0.0, 1.0), across = vec2(-along.y, along.x);
          float stretch = min(far, 260.0) * 0.5;
          vec2 off = along * (position.y * (size + stretch) + (far > 0.5 ? stretch : 0.0)) + across * position.x * size;
          vAt = vec2(position.x, position.y * (size + stretch) / size); vSharp = stretch / size;
          float d = length(p - middle), here = smoothstep(uAmount + 0.02, uAmount - 0.02, seed.x * 0.98 + 0.01);
          vLight = here * smoothstep(0.35, 0.9, near) * (1.0 - smoothstep(${(BOX * 0.36).toFixed(1)}, ${(BOX * 0.5).toFixed(1)}, d)) * smoothstep(0.02, 0.25, p.z) * min(1.0, 1.3 / soft) / (1.0 + vSharp * 0.55);
          gl_Position = q; gl_Position.xy += off * 2.0 / uFull * q.w;
          if (here < 0.01 || a.z > -0.3) gl_Position = vec4(0.0, 0.0, 9.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSky; ${HIDE} in vec2 vAt; in float vLight, vSharp; out vec4 color;
        void main() { hide(0.02); float y = max(abs(vAt.y) - vSharp, 0.0), r = vAt.x * vAt.x + y * y; float a = (exp(-r * 3.2) - 0.04) * vLight; if (a < 0.004) discard; color = vec4(vec3(0.84, 0.92, 1.02) * (0.35 + 0.65 * uSky) * a, a); }`,
    }));
    g.instanceCount = COUNT;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.last = new THREE.Vector3();
    finish.crisp.add(this.mesh);
  }

  /** `amount`: how much of the snow is in the air. `fall`: how fast it sinks, in metres a second. */
  update(dt, amount, fall, eye, line, shutter) {
    this.ahead.value.copy(line).multiplyScalar(4.6);
    this.amount.value = amount;
    this.mesh.visible = amount > 0.003;
    this.drop.value = (this.drop.value + dt * fall) % 8000;
    if (dt) this.rush.value.subVectors(this.last, eye).multiplyScalar((shutter * 0.6 * 0.0167) / Math.max(dt, 0.008));
    if (this.rush.value.lengthSq() > 4) this.rush.value.set(0, 0, 0);
    this.last.copy(eye);
  }
}
