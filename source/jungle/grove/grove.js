import * as THREE from 'three';
import { AIR, SAP, SPARK, WAVES, air } from './shared.js';
import { squeeze } from './compress.js';

export const ROOT = '/Jungle-Biome/grove/';
export const MIRROR_LAYER = 1; // what the water reflects is drawn by its own, simpler set of materials

export async function get(url, onBytes) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const reader = response.body.getReader(), parts = [];
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); onBytes(value.length); }
  return new Blob(parts);
}

/** One picture for the shader out of the threads of sap, the glow around them and the moment the pulse arrives. */
function join(renderer, threads, glow) {
  const n = threads ? 2048 : 1024;
  const target = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 2 });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, defines: threads ? { THREADS: 1 } : {}, uniforms: { uThreads: { value: threads }, uGlow: { value: glow } },
    vertexShader: 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float; uniform sampler2D uThreads, uGlow; in vec2 vUv; out vec4 color;
      void main() {
        float x = clamp(vUv.x, 0.001, 0.999) * 0.5; color = vec4(0.0, textureLod(uGlow, vec2(x, vUv.y), 0.0).r, textureLod(uGlow, vec2(x + 0.5, vUv.y), 0.0).r, 1.0);
        #ifdef THREADS
          color.r = textureLod(uThreads, vUv, 0.0).r;
        #endif
      }`,
  }));
  quad.frustumCulled = false;
  renderer.setRenderTarget(target);
  renderer.render(quad, new THREE.Camera());
  renderer.setRenderTarget(null);
  quad.geometry.dispose(); quad.material.dispose(); glow.dispose(); threads?.dispose();
  return target.texture;
}

const frustum = new THREE.Frustum(), product = new THREE.Matrix4(), eye = new THREE.Vector3();
/** Many pieces of one big geometry, sent to the graphics card in a single command: only those in sight, the nearest first.
 *  Far pieces use a simpler copy (made by lod.mjs) that differs from the full one by less than a dot of the picture. */
export class Blocks extends THREE.Mesh {
  isBatchedMesh = true; // three.js then draws the list below in one go
  colorTexture = null;
  _colorsTexture = null;
  _multiDrawInstances = null;
  _multiDrawCount = 0;

  constructor(geometry, blocks, errors, material, order, layer, dots) {
    super(geometry, material);
    this.dots = dots;
    geometry.boundingSphere ||= new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.pieces = blocks.map(([start, count, x, y, z, r, ...copies]) => ({ start: start * 4, count, copies, level: 0, ball: new THREE.Sphere(new THREE.Vector3(x, y, z), r + 0.2) }));
    this.errors = errors;
    this.slack = layer === MIRROR_LAYER ? 2.2 : 0.95; // in dots; waves blur the reflection anyway
    this.runs = [];
    this._multiDrawStarts = new Int32Array(blocks.length);
    this._multiDrawCounts = new Int32Array(blocks.length);
    this.frustumCulled = false;
    this.renderOrder = order;
    this.layers.set(layer);
  }

  onBeforeRender(renderer, scene, camera) {
    frustum.setFromProjectionMatrix(product.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    eye.setFromMatrixPosition(camera.matrixWorld);
    const dot = (2 * this.slack * (this.hurry || 1)) / (camera.projectionMatrix.elements[5] * this.dots.value); // how much may be wrong, per metre of distance
    const { errors, runs } = this; let n = 0, run = null;
    for (const p of this.pieces) {
      if (p.hidden || (!this.everything && !frustum.intersectsSphere(p.ball))) continue;
      const far = p.ball.distanceToPoint(eye); let k = errors.length;
      while (k > 0 && errors[k - 1] > far * dot * (k > p.level ? 0.75 : 1)) k--; // no hurry to simplify: at the border it would flicker between two copies
      p.level = k;
      const start = k ? p.copies[k * 2 - 2] * 4 : p.start, count = k ? p.copies[k * 2 - 1] : p.count;
      if (run && run.start + run.count * 4 === start && far > run.far - 1.5) { run.count += count; continue; } // neighbours of the same kind go together
      run = runs[n++] ||= { start: 0, count: 0, far: 0 };
      run.start = start; run.count = count; run.far = far;
    }
    for (let i = 1; i < n; i++) { const r = runs[i]; let j = i - 1; while (j >= 0 && runs[j].far > r.far) { runs[j + 1] = runs[j]; j--; } runs[j + 1] = r; }
    for (let i = 0; i < n; i++) { this._multiDrawStarts[i] = runs[i].start; this._multiDrawCounts[i] = runs[i].count; }
    this._multiDrawCount = n;
  }
}

/** Unpacks the forest in a thread of its own (unpack.worker.js). */
const unpack = (blob, packed) => new Promise((done, fail) => {
  const worker = new Worker(new URL('./unpack.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { worker.terminate(); done(data); };
  worker.onerror = (e) => { worker.terminate(); fail(new Error(e.message || 'the forest could not be unpacked')); };
  worker.postMessage({ blob, packed });
});

/** Downloads the forest: geometry with Blender's light baked in, and the pictures that belong to it. */
export async function loadGrove(renderer, onProgress) {
  const meta = await (await fetch(`${ROOT}grove.json`)).json();
  let got = 0;
  const count = (n) => { got += n; onProgress(Math.min(1, got / meta.bytes)); };
  const picture = async (name) => createImageBitmap(await get(`${ROOT}${name}.webp`, count), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const geometry = get(`${ROOT}grove.bin`, count).then((blob) => unpack(blob, meta.packed || []));
  const textures = {};
  const plain = (image, repeat) => { const t = new THREE.Texture(image); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 2; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
  await Promise.all(meta.pictures.map(async (name) => {
    const image = await picture(name);
    textures[name] = /color$/.test(name) ? await squeeze(renderer, image) : name === 'leaves' || name === 'bough' ? await squeeze(renderer, image, { alpha: true, anisotropy: 4 }) : plain(image, name === 'grain');
    renderer.initTexture(textures[name]);
    if (image.close) image.close();
    textures[name].source.data = textures[name].isCompressedTexture ? textures[name].source.data : null;
  }));
  for (const k of ['wa', 'wb']) textures[`${k}_sap`] = join(renderer, textures[`${k}_sap`], textures[`${k}_glow`]);
  return { meta, data: await geometry, textures };
}

export const LEAVES = /* glsl */ `
vec4 leaf(sampler2D map, vec2 uv) {
  vec4 t = texture(map, uv, uFine * 0.7);
  // Small leaves far away must not thin out: their edge moves outwards as the picture shrinks.
  vec2 s = fwidth(uv) * vec2(4096.0, 2048.0);
  float level = max(0.5 * log2(max(dot(s, s) * 0.5, 1e-6)), 0.0);
  if (t.a * (1.0 + level * 0.30) < 0.5) discard;
  return vec4(t.rgb * t.rgb, t.a);
}`;

export const FRAME = /* glsl */ `
layout(location = 0) out vec4 color;
vec3 finish(vec3 c, vec3 view, float d) { float t = clearness(uEye + view * d, d); return c * t + airLight(view) * (1.0 - t); }`;

export function buildGrove({ meta, data, textures }, noise) {
  const view = (T, [offset, length]) => new T(data, offset, length);
  const undelta = (...refs) => { const out = new Uint32Array(refs.reduce((n, r) => n + r[1], 0)); let o = 0; for (const r of refs) { const a = view(Int32Array, r); for (let i = 0, v = 0; i < a.length; i++) out[o++] = v += a[i]; } return out; };
  const common = { ...air, uNoise: { value: noise }, uLo: { value: new THREE.Vector3(...meta.lo) }, uSize: { value: new THREE.Vector3(...meta.size) } };
  const sdf = meta.sdf, solidMap = new THREE.Data3DTexture(view(Uint8Array, sdf.data), ...sdf.n);
  Object.assign(solidMap, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1, needsUpdate: true });
  const half = sdf.step / 2;
  common.uSolid = { value: solidMap };
  common.uSolidLo = { value: new THREE.Vector3(...sdf.lo).subScalar(half) };
  common.uSolidSize = { value: new THREE.Vector3(...sdf.n).multiplyScalar(sdf.step) };
  const group = new THREE.Group();
  const add = (geometry, blocks, material, mirror, order) => {
    group.add(new Blocks(geometry, blocks, meta.lod, material, order, 0, { value: 340 }));
    group.add(new Blocks(geometry, mirror.defines.LEAF ? blocks.filter((b) => b[3] <= 5.5 && b[4] <= 2.2) : blocks, meta.lod, mirror, order, MIRROR_LAYER, { value: 160 }));
  };
  const VERTEX_HEAD = `${AIR}\nuniform vec3 uLo, uSize;\nin vec4 aPos;\n`;

  // ── wood, moss, stone and earth ──────────────────────────────────────────
  const solid = (k, mirror) => new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    defines: mirror ? { MIRROR: 1 } : {},
    side: mirror ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: {
      ...common, uColor: { value: textures[`${k}_color`] }, uNormal: { value: textures[`${k}_normal`] }, uLight: { value: textures[`${k}_light`] }, uSapMap: { value: textures[`${k}_sap`] }, uGrain: { value: textures.grain },
      uMax: { value: new THREE.Vector4(meta[`${k.toUpperCase()}_color`], meta[`${k.toUpperCase()}_sky`] ?? 1, meta[`${k.toUpperCase()}_sunLum`] ?? 1, 0) },
      uSunTint: { value: new THREE.Vector3(...(meta[`${k.toUpperCase()}_sunTint`] || [1, 0.8, 0.5])) },
    },
    vertexShader: /* glsl */ `
      ${VERTEX_HEAD}
      in vec3 aNor; in vec2 aUv;
      out vec2 vUv; out vec3 vN, vP;
      void main() {
        vP = uLo + aPos.xyz * uSize; vP.z += aPos.w * 40.0; vN = aNor; vUv = aUv; // the far trunks reach higher than the box
        gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${AIR} ${SAP} ${SPARK} ${FRAME}
      uniform sampler2D uColor, uNormal, uLight, uSapMap, uGrain, uNoise;
      uniform vec4 uMax; uniform vec3 uSunTint;
      in vec2 vUv; in vec3 vN, vP;
      void main() {
        vec3 view = vP - uEye; float d = length(view); view /= d;
        #ifdef MIRROR
          if (vP.z < 0.004) discard;
        #endif
        vec2 uv = vUv;
        vec3 c = texture(uColor, uv, uFine).rgb; c *= c;
        vec4 light = texture(uLight, uv); light *= light;
        vec3 sap = texture(uSapMap, uv).rgb;
        float moss = smoothstep(0.96, 1.22, c.g / max(c.r, 1e-3)), wet = 1.0 - smoothstep(0.02, 0.16, vP.z);
        c *= uMax.x;
        vec3 sky = light.rgb * vec3(1.07, 1.01, 0.86) * uMax.y * uSky, sun = uSunTint * light.a * uMax.z * sunPatch(vP);
        #ifndef MIRROR
          // Fine grain up close, laid on from the side each spot faces; which side is chosen pixel by pixel.
          vec3 side = abs(vN); side *= side;
          vec2 spot = floor(gl_FragCoord.xy * 0.5); // one choice for every four pixels keeps the picture size right
          float pick = fract(52.9829189 * fract(dot(spot + 5.588 * float(int(uTime * 60.0) & 7), vec2(0.06711056, 0.00583715)))) * (side.x + side.y + side.z);
          vec3 q = vP * 1.35;
          vec3 grain = texture(uGrain, pick < side.x ? q.yz : pick < side.x + side.y ? q.xz : q.xy, uFine).rgb;
          float fine = (mix(grain.g, grain.r, moss) - 0.5) * (1.0 - smoothstep(3.0, 12.0, d));
          c *= exp(fine * mix(1.5, 2.1, moss));
        #endif
        vec3 n = normalize(texture(uNormal, uv, uFine).xyz * 2.0 - 1.0);
        if (dot(n, vN) < 0.0) n = normalize(vN);
        float below = step(vP.z, 0.0), facing = max(-dot(n, view), 0.0);
        c *= mix(1.0, 0.62, wet * (1.0 - moss * 0.5));
        float cold = chill(vP), ice = 0.0;
        if (cold > 0.0) {
          #ifdef MIRROR
            float g = 0.5;
          #else
            float g = mix(grain.g, grain.r, moss);
          #endif
          vec4 drift = texture(uNoise, vP.xy * 0.55 + vP.z * 0.35); float hoar = 0.75 * smoothstep(0.25, 0.75, g) + 0.50 * smoothstep(0.30, 0.72, drift.b) - 0.08;
          ice = rime(cold, n.z * 0.5 + 0.5, hoar);
          float thin = 0.30 * smoothstep(0.62, 0.30, g) * smoothstep(0.35, 0.9, cold) * mix(0.6, 1.3, drift.a); // a breath of white in every crack of the bark
          c = mix(mix(c * (1.0 - 0.35 * cold), RIME, thin), RIME * (0.42 + 0.95 * g), ice);
          moss *= 1.0 - ice; wet *= 1.0 - ice;
        }
        vec3 lit = c * (sky + sun);
        #ifndef MIRROR
          // Moss glows softly along its edge; wet stone and bark catch the sky.
          float rim = 1.0 - facing; rim *= rim * rim;
          lit += c * (sky * 1.6 + sun * 0.9) * rim * moss * 1.3;
          vec3 h = normalize(TO_SUN - view);
          float gloss = (1.0 - moss * 0.85) * mix(0.35, 1.0, wet);
          lit += (sun * pow(max(dot(n, h), 0.0), 36.0) * 0.16 + sky * (0.02 + rim * 0.20) * smoothstep(-0.2, 0.7, reflect(view, n).z)) * gloss;
          lit += ice * sky * (0.05 + 0.35 * rim); // light wanders through the crystals
          lit += (c + 0.012 * gloss) * sparkLight(vP, normalize(mix(n, vN, moss * 0.35)), moss * 0.35, 1.0);
        #endif
        vec2 w = wake(vP, sap.b);
        float vein = sap.r * (1.0 - moss * 0.45);
        lit += icy(GOLD, cold) * c * sap.g * sap.g * w.x * (7.0 - 4.5 * ice);
        lit += icy(GOLD * GOLD * w.x * 2.4 + vec3(1.0, 0.80, 0.45) * w.y * w.y * 3.2, cold) * vein * (1.0 - 0.6 * ice);
        if (below > 0.5) {
          // Under water: tea-coloured, dimmer with depth, with slow nets of sunlight on the floor.
          vec2 e = vP.xy * 0.42; float t = uTime * 0.035;
          float net = 1.0 - abs(texture(uNoise, e + vec2(t, t * 0.6)).b + texture(uNoise, e * 1.31 - vec2(t * 0.8, -t)).b - 1.0) * 5.0;
          lit += c * sun * max(net, 0.0) * max(net, 0.0) * 1.6;
          float murk = exp(vP.z * 2.6 / max(-view.z + 0.30, 0.38));
          lit = lit * vec3(0.62, 0.56, 0.40) * murk + vec3(0.010, 0.016, 0.006) * (uSky + uSunlight) * (1.0 - murk);
        }
        #ifdef MIRROR
          if (!gl_FrontFacing) lit *= 0.12; // the hollow inside of a stone
        #endif
        color = vec4(finish(lit, view, d), 1.0);
      }`,
  });
  for (const k of ['wa', 'wb']) {
    const m = meta[k.toUpperCase()], g = new THREE.BufferGeometry();
    g.setAttribute('aPos', new THREE.BufferAttribute(view(Uint16Array, m.pos), 4, true));
    g.setAttribute('aNor', new THREE.BufferAttribute(view(Int8Array, m.nor), 4, true));
    g.setAttribute('aUv', new THREE.BufferAttribute(view(Uint16Array, m.uv), 2, true));
    g.setIndex(new THREE.BufferAttribute(undelta(m.idx, m.lod), 1));
    add(g, m.blocks, solid(k, false), solid(k, true), 0);
  }

  // ── leaves: they carry Blender's light on both faces, and give way to whatever flies past ──────────
  const BEND = /* glsl */ `
    uniform vec3 uSparkMove;
    vec3 bend(vec3 p, float sway, float phase) {
      float gust = 0.6 + 0.6 * sin(uTime * 0.31 + p.x * 0.35 + p.y * 0.2);
      vec3 off = vec3(sin(uTime * 1.1 + phase * 6.3 + p.x) , cos(uTime * 0.9 + phase * 6.3 + p.y), 0.35 * sin(uTime * 1.7 + phase * 9.0)) * 0.030 * gust;
      off += vec3(sin(uTime * 4.3 + phase * 20.0 + p.z * 9.0), cos(uTime * 3.7 + phase * 17.0 + p.x * 8.0), 0.0) * 0.006 * gust;
      vec3 away = p - uSpark.xyz; float near = exp(-dot(away, away) * 3.4) * min(uSpark.w, 1.0);
      off += (normalize(away + 1e-4) * 0.12 + uSparkMove * 0.10) * near;
      if (uCalls > 0.5) for (int i = 0; i < ${WAVES}; i++) {
        float age = uTime - uWaves[i].w; if (age > 6.0) continue;
        vec3 v = p - uWaves[i].xyz; float r = length(v) + 0.01, b = r - age * 3.1;
        off += (v / r + vec3(0.0, 0.0, 0.5)) * exp(-b * b * 3.0) * uWavePower[i] * 0.13 * exp(-r * 0.12);
      }
      return p + off * sway * (1.0 - 0.9 * chill(p)); // frozen leaves are stiff
    }`;
  const plant = (mirror) => new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide, defines: mirror ? { MIRROR: 1, LEAF: 1 } : {},
    uniforms: { ...common, uLeaves: { value: textures.leaves }, uMax: { value: new THREE.Vector2(meta.plantSky || 1, meta.plantSun || 1) } },
    vertexShader: /* glsl */ `
      ${VERTEX_HEAD} ${SAP} ${BEND}
      in vec4 aNor, aFront, aBack; in vec2 aUv;
      out vec2 vUv; out vec3 vN, vP; out vec4 vFront, vBack; out float vGlow, vCold;
      void main() {
        float packed = floor(aPos.w * 65535.0 + 0.5), sway = floor(packed / 256.0) / 255.0, phase = mod(packed, 256.0) / 255.0;
        vP = bend(uLo + aPos.xyz * uSize, sway, phase); vN = aNor.xyz; vUv = aUv;
        vFront = aFront * aFront; vBack = aBack * aBack;
        float g = max(aNor.w, 0.0); vGlow = g * g * 4.0 * wake(vP, phase).x; vCold = clamp(chill(vP) * (0.86 + 0.28 * phase), 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${AIR} ${SAP} ${SPARK} ${LEAVES} ${FRAME}
      uniform sampler2D uLeaves; uniform vec2 uMax;
      in vec2 vUv; in vec3 vN, vP; in vec4 vFront, vBack; in float vGlow, vCold;
      void main() {
        #ifdef MIRROR
          if (vP.z < 0.004) discard;
        #endif
        vec4 t = leaf(uLeaves, vUv);
        vec3 view = vP - uEye; float d = length(view); view /= d;
        float face = dot(vN, view) < 0.0 ? 1.0 : -1.0;
        vec3 n = normalize(vN) * face;
        vec4 here = face > 0.0 ? vFront : vBack, there = face > 0.0 ? vBack : vFront;
        vec3 warm = vec3(1.0, 0.80, 0.47) * sunPatch(vP) * uMax.y, filtered = vec3(1.12, 1.03, 0.74) * uMax.x * uSky, sky = here.rgb * filtered; // daylight that came through the canopy has lost its blue
        vec3 through = t.rgb * vec3(1.15, 1.25, 0.42);
        if (vCold > 0.0) { // rime grows along the veins and the edge first
          float a = rime(vCold, 0.5 + 0.5 * abs(n.z), 1.0 - smoothstep(0.02, 0.22, t.g));
          t.rgb = mix(t.rgb * (1.0 - 0.4 * vCold), HOAR * (0.50 + 1.6 * t.g), a); through = mix(through * (1.0 - 0.5 * vCold), HOAR * 0.42, a);
        }
        vec3 lit = t.rgb * (sky + warm * here.a) + through * (there.rgb * filtered + warm * there.a) * 0.55;
        #ifndef MIRROR
          float f = 1.0 - max(-dot(view, n), 0.0); f *= f * f;
          vec3 h = normalize(TO_SUN - view);
          lit += sky * (0.025 + 0.16 * f) * smoothstep(-0.1, 0.8, reflect(view, n).z) + warm * here.a * pow(max(dot(n, h), 0.0), 28.0) * 0.14;
          lit += t.rgb * sparkLight(vP, n, 0.25, 0.0) + through * sparkLight(vP, -n, 0.1, 0.0) * 0.7;
        #endif
        lit += icy(GOLD, vCold) * (t.rgb + through * 0.4) * vGlow * (6.0 - 4.0 * vCold);
        color = vec4(finish(lit, view, d), 1.0);
      }`,
  });
  {
    const m = meta.WP, g = new THREE.BufferGeometry();
    g.setAttribute('aPos', new THREE.BufferAttribute(view(Uint16Array, m.pos), 4, true));
    g.setAttribute('aNor', new THREE.BufferAttribute(view(Int8Array, m.nor), 4, true));
    g.setAttribute('aUv', new THREE.BufferAttribute(view(Uint16Array, m.uv), 2, true));
    g.setAttribute('aFront', new THREE.BufferAttribute(view(Uint8Array, m.front), 4, true));
    g.setAttribute('aBack', new THREE.BufferAttribute(view(Uint8Array, m.back), 4, true));
    g.setIndex(new THREE.BufferAttribute(undelta(m.idx, m.lod), 1));
    add(g, m.blocks, plant(false), plant(true), 1);
  }

  // ── the crown: leafy boughs, path traced once from above and below, held against the sky ─────────────
  {
    const f = meta.boughs, at = view(Float32Array, f.at), cells = new Map();
    const card = new THREE.PlaneGeometry(1.9, 1.9, 4, 2), p = card.attributes.position; // slightly arched, so no bough is ever a flat board
    for (let i = 0; i < p.count; i++) p.setZ(i, -0.16 * p.getX(i) ** 2 - 0.22 * p.getY(i) ** 2 + 0.05 * Math.sin(p.getX(i) * 5));
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
      uniforms: { ...common, uBough: { value: textures.bough }, uFacing: { value: textures.bough_facing } },
      vertexShader: /* glsl */ `
        ${AIR} ${SAP} ${BEND}
        in vec4 aX, aY, aZ, aAt;
        out vec2 vUv; out vec3 vP, vX, vY, vZ; out vec2 vOpen; out float vCold;
        void main() {
          mat3 m = mat3(aX.xyz, aY.xyz, aZ.xyz); float seed = fract(dot(aAt.xyz, vec3(0.37, 0.71, 0.13)));
          vP = bend(aAt.xyz + m * position, 0.6 + 1.5 * min(length(position), 1.5), seed);
          vCold = chill(vP);
          vX = normalize(aX.xyz); vY = normalize(aY.xyz); vZ = normalize(aZ.xyz);
          vUv = vec2((uv.x + step(0.5, fract(seed * 7.0))) * 0.5, 1.0 - uv.y);
          // No light was baked for these: high boughs stand in the sky, low ones in the shade of the others.
          vOpen = vec2(smoothstep(3.0, 17.0, vP.z) * (0.62 + 0.38 * sin(aAt.x * 1.7 + aAt.y * 2.3)) + 0.10, 0.70 + 0.5 * fract(seed * 13.0));
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${AIR} ${FRAME}
        uniform sampler2D uBough, uFacing, uNoise;
        in vec2 vUv; in vec3 vP, vX, vY, vZ; in vec2 vOpen; in float vCold;
        void main() {
          vec4 t = texture(uBough, vUv, -1.4);
          vec2 e = fwidth(vUv) * vec2(2048.0, 1024.0); float level = max(0.5 * log2(max(dot(e, e) * 0.5, 1e-6)), 0.0);
          if (t.a * (1.0 + max(level - 1.0, 0.0) * 0.22) < 0.42) discard;
          t.rgb *= t.rgb;
          vec3 f = texture(uFacing, vUv).xyz * 2.0 - 1.0, n = normalize(vX * f.x + vY * f.y + vZ * f.z);
          vec3 view = vP - uEye; float d = length(view); view /= d;
          float s = dot(n, TO_SUN), seen = -dot(vZ, view), same = step(0.0, dot(vZ, TO_SUN) * seen);
          // Seen from the lit side a leaf is dull; seen against the sun it burns green and gold.
          vec3 through = t.rgb * vec3(0.92, 1.12, 0.34), q = vP - TO_SUN * dot(vP, TO_SUN);
          if (vCold > 0.0) { float a = rime(vCold, 0.5 + 0.5 * n.z, 1.0 - smoothstep(0.02, 0.25, t.g)); t.rgb = mix(t.rgb * (1.0 - 0.4 * vCold), HOAR * (0.5 + 1.3 * t.g), a); through = mix(through * (1.0 - 0.4 * vCold), HOAR * 0.55, a); }
          float gap = smoothstep(0.34, 0.60, texture(uNoise, q.xz * 0.085 + uTime * 0.0012).b) * (0.45 + 0.55 * vOpen.x);
          vec3 warm = vec3(1.0, 0.82, 0.52) * sunPatch(vP) * 3.6 * (0.25 + 0.75 * abs(s)) * gap;
          vec3 sky = mix(vec3(0.18, 0.27, 0.19), vec3(0.46, 0.62, 0.52), 0.5 + 0.5 * abs(n.z)) * vOpen.x * uSky;
          vec3 lit = (t.rgb * (sky * 0.65 + warm * same) + through * (sky * 0.55 + warm * (1.0 - same) * 1.1)) * vOpen.y;
          color = vec4(finish(lit, view, d), 1.0);
        }`,
    });
    // A window through the leaves: from where the story begins and ends, the waterfall far behind must be seen (giants.js).
    const hides = (x, y, z) => [[-0.6, -7.4, 1.15], [0.7, -7.9, 1.75]].some(([ex, ey, ez]) => { const t = (y - ey) / (15 - ey); return t > 0.2 && t < 1.02 && Math.abs(ex + (-4.5 - ex) * t - x) < 1.9 * t + 0.75 && z < ez + (12.5 - ez) * t + 0.6; });
    for (let i = 0; i < f.n; i++) { const o = i * 12, key = `${Math.floor(at[o + 9] / 9)},${Math.floor(at[o + 10] / 9)},${Math.floor(at[o + 11] / 9)}`; if (hides(at[o + 9], at[o + 10], at[o + 11])) continue; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(i); }
    // All boughs in one command, cell by cell: only the cells in sight are drawn.
    const corners = p.count, faces = card.index.array, total = [...cells.values()].reduce((sum, l) => sum + l.length, 0), index = new Uint32Array(total * faces.length), pieces = [];
    const data = { position: [3, new Float32Array(total * corners * 3)], uv: [2, new Float32Array(total * corners * 2)], aX: [4, new Float32Array(total * corners * 4)], aY: [4, new Float32Array(total * corners * 4)], aZ: [4, new Float32Array(total * corners * 4)], aAt: [4, new Float32Array(total * corners * 4)] };
    let n = 0;
    for (const list of cells.values()) {
      const start = n * faces.length, box = new THREE.Box3(), c = new THREE.Vector3(), ball = new THREE.Sphere();
      for (const i of list) {
        box.expandByPoint(c.fromArray(at, i * 12 + 9));
        data.position[1].set(p.array, n * corners * 3); data.uv[1].set(card.attributes.uv.array, n * corners * 2);
        ['aX', 'aY', 'aZ', 'aAt'].forEach((name, k) => { const own = at.subarray(i * 12 + k * 3, i * 12 + k * 3 + 3); for (let v = 0; v < corners; v++) data[name][1].set(own, (n * corners + v) * 4); });
        for (let k = 0; k < faces.length; k++) index[n * faces.length + k] = faces[k] + n * corners;
        n++;
      }
      box.expandByScalar(3).getBoundingSphere(ball);
      pieces.push([start, list.length * faces.length, ...ball.center.toArray(), ball.radius]);
    }
    const g = new THREE.BufferGeometry();
    for (const name in data) g.setAttribute(name, new THREE.BufferAttribute(data[name][1], data[name][0]));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    const crown = new Blocks(g, pieces, [], material, 2, 0, { value: 1 });
    crown.layers.enable(MIRROR_LAYER);
    group.add(crown);
  }

  // ── hanging vines ───────────────────────────────────────────────
  {
    const v = meta.vines, p = view(Float32Array, v.data), pos = [], nor = [], index = [], a = new THREE.Vector3(), t = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3(), S = 5;
    for (let i = 0; i < v.n; i++) for (let j = 0; j < v.points; j++) {
      const o = (i * v.points + j) * 4, o0 = (i * v.points + Math.max(0, j - 1)) * 4, o1 = (i * v.points + Math.min(v.points - 1, j + 1)) * 4;
      a.fromArray(p, o); t.set(p[o1] - p[o0], p[o1 + 1] - p[o0 + 1], p[o1 + 2] - p[o0 + 2]).normalize(); e.crossVectors(t, Math.abs(t.z) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)).normalize(); f.crossVectors(t, e);
      const base = pos.length / 3, r = 0.018 * p[o + 3];
      for (let k = 0; k < S; k++) { const c = Math.cos((k / S) * 6.283), s = Math.sin((k / S) * 6.283); nor.push(e.x * c + f.x * s, e.y * c + f.y * s, e.z * c + f.z * s); pos.push(a.x + r * nor.at(-3), a.y + r * nor.at(-2), a.z + r * nor.at(-1)); if (j) { const q = base - S, k1 = (k + 1) % S; index.push(q + k, base + k, q + k1, q + k1, base + k, base + k1); } }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: common, side: THREE.DoubleSide,
      vertexShader: `${AIR} ${SAP} ${BEND} out vec3 vN, vP; void main() { vP = bend(position, 0.8, 0.3); vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
      fragmentShader: `${AIR} ${FRAME} in vec3 vN, vP; void main() { vec3 view = vP - uEye; float d = length(view); view /= d; vec3 n = normalize(vN); color = vec4(finish(mix(vec3(0.075, 0.058, 0.030), HOAR * 0.8, rime(chill(vP), 0.7 + 0.3 * n.z, 0.5)) * (vec3(0.35, 0.46, 0.32) * uSky * (0.6 + 0.4 * n.z) + vec3(2.2, 1.7, 1.0) * max(dot(n, TO_SUN), 0.0) * 0.5 * sunPatch(vP)), view, d), 1.0); }`,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    group.add(mesh);
  }
  group.traverse((o) => { o.matrixAutoUpdate = false; });
  return { group, common, solidAt: solidSampler(sdf, view(Uint8Array, sdf.data)) };
}

/** The same map of solid things, for everything that flies: distance to the nearest surface, negative inside. */
function solidSampler({ lo, step, n }, d) {
  const at = (x, y, z) => d[(z * n[1] + y) * n[0] + x];
  return (p) => {
    const x = Math.min(n[0] - 1.001, Math.max(0, (p.x - lo[0]) / step)), y = Math.min(n[1] - 1.001, Math.max(0, (p.y - lo[1]) / step)), z = Math.min(n[2] - 1.001, Math.max(0, (p.z - lo[2]) / step));
    const i = x | 0, j = y | 0, k = z | 0, u = x - i, v = y - j, w = z - k;
    const plane = (q) => (at(i, j, q) * (1 - u) + at(i + 1, j, q) * u) * (1 - v) + (at(i, j + 1, q) * (1 - u) + at(i + 1, j + 1, q) * u) * v;
    return ((plane(k) * (1 - w) + plane(k + 1) * w) - 128) / 40;
  };
}
