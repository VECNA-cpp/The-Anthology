import * as THREE from 'three';
import { AIR, air } from './shared.js';
import { Blocks, FRAME, get, LEAVES, ROOT } from './grove.js';
import { squeeze } from './compress.js';

// Behind the source stand five giants, one for every skill, and a cliff the water falls over: modelled and lit in Blender (v2/giants.py).
// While its chapter is told, golden sap climbs up its giant, so whoever has heard the whole story stands before a forest that is awake.
const COUNT = 5;
const WHO = (name) => `uniform float ${name}[${COUNT}];`;

export class Giants {
  static async load(renderer) {
    const picture = async (name) => {
      const image = await createImageBitmap(await get(`${ROOT}${name}.webp`, () => {}), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const t = await squeeze(renderer, image);
      renderer.initTexture(t);
      if (image.close) image.close();
      return [name, t];
    };
    const [meta, data, ...pictures] = await Promise.all([
      fetch(`${ROOT}giants.json`).then((r) => r.json()),
      get(`${ROOT}giants.bin`, () => {}).then((blob) => new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
      ...['giants', 'pillars', 'cliff'].flatMap((n) => [picture(`${n}_color`), picture(`${n}_light`)]),
    ]);
    return { meta, data, pictures: Object.fromEntries(pictures) };
  }

  constructor({ meta, data, pictures }, noise, textures) {
    this.group = new THREE.Group();
    this.awake = new Float32Array(COUNT);
    this.goal = new Float32Array(COUNT);
    this.view = (T, [at, n]) => new T(data, at, n);
    const uniforms = { ...air, uNoise: { value: noise }, uLeaves: { value: textures.leaves }, uAwake: { value: this.awake } };
    this.lit = 0; // how many of them are awake, 0 to 1
    this.trunks('pillars', meta.pillars, uniforms, pictures); // ten slimmer trees, nearer
    this.trunks('giants', meta.giants, uniforms, pictures);
    this.falls(meta, uniforms, pictures);
    this.group.traverse((o) => { o.matrixAutoUpdate = false; });
  }

  add(geometry, material, order) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = order;
    this.group.add(mesh);
    return mesh;
  }

  /** All giants of a kind in one command, but whichever the visitor cannot see is left out. */
  split(m, attributes, material, order) {
    const pos = this.view(Uint16Array, m.pos), idx = this.view(Uint32Array, m.idx), g = new THREE.BufferGeometry(), own = { uLo: { value: new THREE.Vector3(...m.lo) }, uSize: { value: new THREE.Vector3(...m.size) } };
    material.uniforms = { ...material.uniforms, ...own };
    g.setAttribute('aPos', new THREE.BufferAttribute(pos, 4, true));
    for (const [name, T, size, norm] of attributes) g.setAttribute(name, new THREE.BufferAttribute(this.view(T, m[name]), size, norm));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const pieces = (m.each || [idx.length]).map((end, i, all) => {
      const box = new THREE.Box3(), p = new THREE.Vector3(), start = i ? all[i - 1] : 0, ball = new THREE.Sphere();
      for (let k = start; k < end; k += 3) { const o = idx[k] * 4; box.expandByPoint(p.set(pos[o], pos[o + 1], pos[o + 2]).divideScalar(65535).multiply(own.uSize.value).add(own.uLo.value)); }
      box.getBoundingSphere(ball);
      return [start, end - start, ...ball.center.toArray(), ball.radius];
    });
    const mesh = new Blocks(g, pieces, [], material, order, 0, { value: 1 });
    this.group.add(mesh);
    return mesh;
  }

  trunks(name, meta, uniforms, pictures) {
    const near = name === 'pillars';
    const place = 'uniform vec3 uLo, uSize; in vec4 aPos;', material = (o) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, ...o });
    this.split(meta.trunk, [['uv', Uint16Array, 2, true], ['who', Uint8Array, 4, false]], material({
      uniforms: { ...uniforms, uColor: { value: pictures[`${name}_color`] }, uLight: { value: pictures[`${name}_light`] } },
      vertexShader: `${place} in vec4 who; ${WHO('uAwake')} out vec3 vP; out vec2 vUv; out float vAwake; void main() { vP = uLo + aPos.xyz * uSize; vUv = uv; vAwake = ${near ? '0.0' : 'uAwake[int(who.x + 0.5)]'}; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
      fragmentShader: /* glsl */ `
        ${AIR} ${FRAME}
        uniform sampler2D uColor, uLight; in vec3 vP; in vec2 vUv; in float vAwake;
        void main() {
          vec3 view = vP - uEye; float d = length(view); view /= d;
          vec3 c = texture(uColor, vUv, uFine).rgb, l = texture(uLight, vUv, uFine).rgb; c *= c * 0.4545; l.xy *= l.xy * vec2(0.9, 1.1);
          vec3 lit = c * (vec3(0.62, 0.72, 0.52) * uSky * 1.9 * l.x + vec3(1.0, 0.80, 0.47) * 2.1 * l.y * sunPatch(vP));
          float cold = chill(vP);
          if (cold > 0.0) { float a = rime(cold, 0.66, 1.0 - smoothstep(0.02, 0.30, c.g)); lit = mix(lit * (1.0 - 0.3 * cold), HOAR * (0.55 + 1.6 * c.g) * (vec3(0.62, 0.72, 0.62) * uSky * 1.9 * l.x + sunPatch(vP) * 1.6 * l.y), a); }
          float up = vAwake * 1.12 - vP.z / 17.0, run = smoothstep(0.0, 0.06, up);
          lit += (c * 7.0 + 0.012) * icy(vec3(1.0, 0.50, 0.13), cold) * l.z * run * (0.75 + 0.9 * exp(-max(up, 0.0) * 9.0)); // the sap shines on the bark around it
          float k = clearness(vP, d) * (1.0 - smoothstep(0.38, 0.62, view.z)); // their tops are lost in the mist
          color = vec4(lit * k + airLight(view) * (1.0 - k), 1.0);
        }`,
    }), near ? 1.6 : 2);
    this.split(meta.leaf, [['nor', Int8Array, 4, false], ['uv', Uint16Array, 2, true], ['lit', Uint8Array, 4, true]], material({
      uniforms, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        ${AIR} ${place} in vec4 nor, lit; out vec3 vP; out vec2 vUv; out vec4 vLit;
        void main() {
          vP = uLo + aPos.xyz * uSize; vUv = uv; vLit = vec4(lit.xy * lit.xy, nor.w, 0.5 + 0.5 * nor.z / 127.0);
          if (nor.w > 1.5) vP += 0.016 * vec3(sin(uTime * 1.3 + vP.z * 3.0 + vP.x), cos(uTime * 1.1 + vP.z * 2.0), sin(uTime * 1.7 + vP.x * 5.0));
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${AIR} ${FRAME} ${LEAVES}
        uniform sampler2D uLeaves; in vec3 vP; in vec2 vUv; in vec4 vLit;
        void main() {
          vec3 view = vP - uEye; float d = length(view); view /= d;
          vec3 c = vLit.z > 1.5 ? leaf(uLeaves, vUv).rgb : vec3(0.060, 0.045, 0.026);
          vec3 lit = c * (vec3(0.62, 0.72, 0.52) * uSky * (0.25 + 1.1 * vLit.x) * (0.6 + 0.6 * vLit.w) + vec3(1.0, 0.82, 0.44) * 2.4 * vLit.y * sunPatch(vP));
          float cold = chill(vP); if (cold > 0.0) lit = mix(lit, HOAR * (0.5 + 1.8 * c.g) * uSky * (0.30 + 0.9 * vLit.x) * 0.8, rime(cold, vLit.w, 0.4));
          float k = clearness(vP, d) * (1.0 - smoothstep(0.38, 0.62, view.z));
          color = vec4(lit * k + airLight(view) * (1.0 - k), 1.0);
        }`,
    }), near ? 1.8 : 2.2);
    if (!near) this.veins = this.split(meta.vein, [['nor', Int8Array, 4, true], ['who', Uint16Array, 2, false]], material({
      uniforms, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        ${AIR} ${place} in vec4 nor; in vec2 who; ${WHO('uAwake')} out vec3 vP; out vec2 vSap;
        void main() {
          float up = uAwake[int(who.x + 0.5)] * 1.12 - who.y * 1.1 / 65535.0, on = smoothstep(0.0, 0.05, up);
          vP = uLo + aPos.xyz * uSize; vSap = vec2(on, exp(-max(up, 0.0) * 9.0));
          gl_Position = on > 0.0 ? projectionMatrix * viewMatrix * vec4(vP - nor.xyz * (1.0 - on) * 0.05, 1.0) : vec4(0.0, 0.0, 9.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${AIR} ${FRAME} in vec3 vP; in vec2 vSap;
        void main() {
          vec3 view = vP - uEye; float d = length(view); view /= d;
          float beat = 0.5 + 0.5 * sin(vP.z * 1.3 - uTime * 1.6 + vP.x); beat *= beat;
          vec3 c = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.74, 0.32), beat) * vSap.x * (1.7 + 2.0 * beat + 3.0 * vSap.y); c = icy(c, chill(vP));
          float k = mix(clearness(vP, d), 1.0, 0.40) * (1.0 - smoothstep(0.38, 0.62, view.z)); // light finds its way through mist a little further
          color = vec4(c * k + airLight(view) * (1.0 - k), 1.0);
        }`,
    }), 2.1);
  }

  /** Where the rain comes back: water falls out of the mist over a mossy cliff, far behind the spring it feeds. */
  falls(meta, uniforms, { cliff_color, cliff_light }) {
    this.split(meta.cliff, [['uv', Uint16Array, 2, true]], new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { ...uniforms, uColor: { value: cliff_color }, uLight: { value: cliff_light } }, side: THREE.DoubleSide,
      vertexShader: 'uniform vec3 uLo, uSize; in vec4 aPos; out vec3 vP; out vec2 vUv; void main() { vP = uLo + aPos.xyz * uSize; vUv = vec2(uv.x, uv.y); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
      fragmentShader: /* glsl */ `
        ${AIR} ${FRAME}
        uniform sampler2D uColor, uLight, uNoise; in vec3 vP; in vec2 vUv;
        void main() {
          vec3 view = vP - uEye; float d = length(view); view /= d;
          float side = smoothstep(0.0, 2.6, min(vP.x + 10.4, 1.6 - vP.x) + (texture(uNoise, vP.xz * 0.12).b - 0.5) * 2.2 - max(vP.z - 10.5, 0.0) * 0.5);
          if (side < 0.35) discard;
          vec3 c = texture(uColor, vUv, uFine).rgb, l = texture(uLight, vUv, uFine).rgb; c *= c * 0.4545; l.xy *= l.xy * vec2(0.9, 1.1);
          c *= 1.0 - 0.45 * exp(-pow((vP.x + 4.5) / 1.5, 2.0)); // wet
          vec3 lit = c * (vec3(0.62, 0.72, 0.52) * uSky * 1.8 * l.x + vec3(1.0, 0.80, 0.47) * 2.2 * l.y * sunPatch(vP));
          float cold = chill(vP); if (cold > 0.0) lit = mix(lit, HOAR * (0.5 + 1.6 * c.g) * uSky * (0.15 + 1.3 * l.x), rime(cold, 0.72, 1.0 - smoothstep(0.02, 0.25, c.g)));
          float k = clearness(vP, d) * (1.0 - smoothstep(0.30, 0.46, view.z));
          color = vec4(lit * k + airLight(view) * (1.0 - k), 1.0);
        }`,
    }), 2.5);
    const w = new THREE.BufferGeometry();
    w.setAttribute('position', new THREE.BufferAttribute(this.view(Float32Array, meta.water.pos), 3));
    w.setAttribute('uv', new THREE.BufferAttribute(this.view(Float32Array, meta.water.uv), 2));
    w.setIndex(new THREE.BufferAttribute(this.view(Uint32Array, meta.water.idx), 1));
    w.computeBoundingSphere();
    this.flow = { value: 1 }; // through gaps in nearby leaves it would only glint and disturb: it shows where there is a view of it
    this.water = this.add(w, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { ...uniforms, uFlow: this.flow }, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'out vec3 vP; out vec2 vUv; void main() { vP = position; vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        ${AIR} uniform sampler2D uNoise; uniform float uFlow; in vec3 vP; in vec2 vUv; out vec4 color;
        void main() {
          vec3 view = vP - uEye; float d = length(view); view /= d;
          float seed = floor(vUv.x * 0.25 + 0.001), u = vUv.x - seed * 4.0, run = sqrt(max(14.4 - vP.z, 0.0));
          float a = texture(uNoise, vec2(vP.x * 0.42 + seed, run * 0.30 - uRun * 0.20)).b, b = texture(uNoise, vec2(vP.x * 0.95 + seed, run * 0.62 - uRun * 0.34)).a;
          float rim = 1.0 - smoothstep(0.45, 1.0, abs(fract(vUv.x) * 2.0 - 1.0) + (a - 0.5) * 0.5), strand = smoothstep(0.32, 0.80, a * 0.62 + b * 0.45);
          float alpha = uFlow * rim * (0.26 + 0.70 * strand) * smoothstep(14.3, 12.5, vP.z);
          float k = mix(clearness(vP, d), 1.0, 0.45) * (1.0 - smoothstep(0.30, 0.46, view.z));
          vec3 c = vec3(0.56, 0.64, 0.55) * uSky * (0.40 + 0.60 * strand) + vec3(1.0, 0.86, 0.60) * uWarm * uSunlight * strand * (0.35 + 0.55 * smoothstep(2.0, 9.0, vP.z)); // the sun reaches its upper half
          c += vec3(1.0, 0.52, 0.14) * uGold * strand * 0.35;
          float cold = chill(vP); if (cold > 0.0) { alpha = mix(alpha, uFlow * rim * smoothstep(14.3, 12.5, vP.z) * (0.55 + 0.4 * b), cold); c = mix(c, vec3(0.42, 0.62, 0.80) * uSky * (0.35 + 1.0 * a * b), cold); } // a curtain of ice
          color = vec4((c * k + airLight(view) * (1.0 - k)) * alpha, alpha);
        }`,
    }), 4.5);
  }

  /** Everything visible once, so nothing has to be prepared later. */
  show() { for (const o of this.group.children) { o.visible = o.everything = true; o.frustumCulled = false; } this.first = true; }

  /** `strength` 1: its root was touched. A little less: its chapter was told. */
  wake(i, strength) { if (i >= 0 && i < COUNT) this.goal[i] = Math.max(this.goal[i], strength); }

  update(dt, at) {
    const near = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    this.flow.value = Math.max(1 - near(0.40, 0.70, at), near(5.35, 5.65, at), near(3.45, 3.75, at) * (1 - near(4.2, 4.5, at)));
    if (this.first) { this.first = false; for (const o of this.group.children) { o.everything = false; o.frustumCulled = !o.pieces; } }
    for (let i = 0; i < COUNT; i++) { this.awake[i] += Math.min(dt * 0.16, Math.max(0, this.goal[i] - this.awake[i])); this.veins.pieces[i].hidden = this.awake[i] <= 0.002; }
    this.veins.visible = this.awake.some((x) => x > 0.002);
    if (!this.first) this.water.visible = this.flow.value > 0.004;
    this.lit = this.awake.reduce((s, x) => s + x, 0) / COUNT;
  }
}
