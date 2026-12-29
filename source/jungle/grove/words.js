import * as THREE from 'three';
import { AIR, air, SAP, SPARK } from './shared.js';
import { FRAME, get, LEAVES, ROOT } from './grove.js';
import { LAST } from './film.js';

const V = (a) => new THREE.Vector3(...a);
const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TOUCHES = 6;
const LEAF = [595 / 1600, 9 / 800, 200 / 1600, 85 / 800], WIDE = 0.425; // the big leaf in the shared leaf picture, and how wide it is for its length
const INK = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

// How a skill's leaf lies in the air. `q`: along the leaf from the stalk, and across it, in lengths of the leaf.
const SHAPE = /* glsl */ `
uniform vec3 uFoot, uAlong, uAcross, uFacing; uniform float uLength, uOpen, uLean, uSeed;
vec3 leafAt(vec2 q, float lift, out vec3 n) {
  float shut = 1.0 - uOpen, a = 0.17 + shut * 1.42, y = abs(q.y), side = sign(q.y), x = q.x * (0.22 + 0.78 * uOpen);
  float bow = 0.13 + 0.55 * shut + 0.02 * sin(uTime * 1.1 + uSeed);
  vec3 p = vec3(x, side * y * cos(a) + x * (0.018 * sin(uTime * 0.8 + uSeed * 2.0) - 0.45 * shut), y * sin(a) - bow * x * x + uLean * x * 0.16);
  n = normalize(uFacing + uAlong * (2.0 * bow * x - uLean * 0.16) - uAcross * side * tan(min(a, 1.2)) * (1.0 - smoothstep(0.03, 0.0, y)));
  vec3 at = uFoot + (uAlong * p.x + uAcross * p.y + uFacing * p.z) * uLength + n * lift;
  vec3 away = at - uSpark.xyz; float near = exp(-dot(away, away) * 7.0) * min(uSpark.w, 1.0);
  return at + (normalize(away + 1e-4) * 0.05 + uSparkMove * 0.045) * near * q.x;
}`;

/** The story, written by the forest itself: titles woven from roots, and skills glowing in the veins of leaves. */
export class Words {
  static async load(onBytes) {
    const [meta, blob] = await Promise.all([fetch(`${ROOT}words.json`).then((r) => r.json()), get(`${ROOT}words.bin`, onBytes)]);
    return { meta, data: await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() };
  }

  constructor({ meta, data }, textures, common, finish, solidMax) {
    this.group = new THREE.Group();
    this.common = common;
    this.places = meta.places.map((p, i) => this.title(p, i, data, textures, meta.abc, finish));
    this.group.traverse((o) => { o.matrixAutoUpdate = false; });
    this.over = null; // the leaf under the cursor
    this.solidMax = solidMax;
  }

  title(m, i, data, textures, abc, finish) {
    const view = (T, [at, n]) => new T(data, at, n), g = new THREE.BufferGeometry();
    g.setAttribute('aPos', new THREE.BufferAttribute(view(Uint16Array, m.pos), 4, true));
    g.setAttribute('aOff', new THREE.BufferAttribute(view(Uint16Array, m.off), 4, true));
    g.setAttribute('aNor', new THREE.BufferAttribute(view(Int8Array, m.nor), 4, true));
    g.setAttribute('aUv', new THREE.BufferAttribute(view(Uint16Array, m.uv), 2, true));
    g.setAttribute('aLit', new THREE.BufferAttribute(view(Uint8Array, m.lit), 4, true));
    g.setIndex(new THREE.BufferAttribute(view(Uint32Array, m.idx), 1));
    const f = m.frame, own = {
      uGrow: { value: 0 }, uGlow: { value: 0 }, uTouch: { value: Array.from({ length: TOUCHES }, () => new THREE.Vector4(0, 0, 0, -1)) },
      uTop: { value: f.eye[2] + 9 }, uFront: { value: V(f.right).cross(V(f.up)).normalize() },
    };
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
      uniforms: { ...this.common, ...own, uLeaves: { value: textures.leaves }, uGrain: { value: textures.grain }, uLo: { value: V(m.lo) }, uSize: { value: V(m.size) }, uReach: { value: m.reach } },
      vertexShader: /* glsl */ `
        ${AIR} ${SAP}
        uniform vec3 uLo, uSize, uSparkMove, uFront; uniform float uReach, uGrow, uTop; uniform vec4 uTouch[${TOUCHES}];
        in vec4 aPos, aOff, aNor, aLit; in vec2 aUv;
        out vec3 vN, vP, vLit; out vec2 vUv; out vec2 vWake; flat out int vKind; out float vAlong, vTip;
        void main() {
          vec3 c = uLo + aPos.xyz * uSize, o = (aOff.xyz * 2.0 - 1.0) * uReach;
          float code = floor(aOff.w * 65535.0 / 256.0 + 0.5); vKind = int(code / 64.0); vAlong = fract(code / 64.0);
          float f = clamp((uGrow * 1.10 - aPos.w) / 0.10, 0.0, 1.0); vTip = f * (1.0 - f) * 4.0; f = f * f * (3.0 - 2.0 * f);
          if (vKind == 3) { // a bud: it opens where the visitor has touched
            float open = 0.0;
            for (int i = 0; i < ${TOUCHES}; i++) open = max(open, smoothstep(0.0, 0.9, uTouch[i].w - distance(c, uTouch[i].xyz) * 1.6));
            f *= 0.12 + 0.88 * open;
          }
          // It hangs: a slow swing, and it gives way to the light passing by.
          float hang = max(uTop - c.z, 0.0);
          c += uFront * hang * 0.010 * sin(uTime * 0.62 + c.x * 0.5) + vec3(0.004, 0.0, 0.0) * hang * sin(uTime * 0.47);
          vec3 away = c - uSpark.xyz; float near = exp(-dot(away, away) * 9.0) * min(uSpark.w, 1.0);
          c += (normalize(away + 1e-4) * 0.030 + uSparkMove * 0.022) * near;
          if (vKind >= 2) o += length(o) * 0.10 * vec3(sin(uTime * 1.7 + c.x * 5.0), cos(uTime * 1.3 + c.z * 6.0), sin(uTime * 2.1 + c.x * 9.0));
          vP = c + o * f; vN = aNor.xyz; vLit = aLit.xyz * aLit.xyz; vUv = aUv; vWake = wake(vP, vAlong * 0.2);
          gl_Position = f > 0.0 ? projectionMatrix * viewMatrix * vec4(vP, 1.0) : vec4(0.0, 0.0, 9.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${AIR} ${SAP} ${SPARK} ${LEAVES} ${FRAME}
        uniform sampler2D uLeaves, uGrain; uniform float uGlow;
        in vec3 vN, vP, vLit; in vec2 vUv; in vec2 vWake; flat in int vKind; in float vAlong, vTip;
        void main() {
          float cold = chill(vP);
          vec3 view = vP - uEye; float d = length(view); view /= d;
          vec3 n = normalize(vN), warm = vec3(1.0, 0.80, 0.47) * sunPatch(vP) * 2.6, sky = vec3(0.62, 0.72, 0.50) * uSky, lit;
          float beat = 0.5 + 0.5 * sin(vAlong * 9.0 - uTime * 1.1); beat *= beat;
          float sap = uGlow * (0.62 + 0.55 * beat) + vWake.x * 0.8 * uGlow + vWake.y * 1.6 + vTip * 1.4;
          if (vKind == 1) { // the core: living sap
            float rim = max(-dot(n, view), 0.0);
            lit = mix(vec3(1.00, 0.38, 0.06), vec3(1.90, 1.18, 0.42), rim * rim) * (0.05 + sap);
            if (cold > 0.0) { // it freezes from the skin inwards: clear ice, bright along its edge, with the last light still inside
              float edge = 1.0 - rim; edge *= edge;
              vec3 back = refract(view, n, 0.76), ray = reflect(view, n), q = vP * 3.1 + back * 0.22, a = abs(n);
              vec3 flaw = texture(uGrain, a.x > a.z ? q.yz : q.xz, uFine).rgb; // cracks and bubbles, deeper than the skin
              float line = smoothstep(0.62, 0.86, flaw.g), sheen = smoothstep(0.62, 0.95, ray.z + (flaw.r - 0.5) * 0.25), spark = pow(max(dot(ray, normalize(TO_SUN + vec3(0.2, -0.9, 0.2))), 0.0), 26.0);
              vec3 ice = mix(vec3(0.020, 0.075, 0.130), vec3(0.10, 0.36, 0.55), rim * (0.35 + 0.65 * flaw.r)) * uSky * 0.9;
              ice += vec3(0.62, 0.84, 1.0) * uSky * (edge * 0.55 + sheen * 0.75 + line * 0.30) + vec3(1.0) * spark * 1.6 + vec3(0.20, 0.72, 1.15) * sap * 0.62 * rim * rim;
              lit = mix(lit, ice, smoothstep(0.15, 0.75, cold + (edge - 0.5) * 0.3));
            }
            color = vec4(finish(lit, view, d), 1.0);
            return;
          }
          if (vKind == 0) {
            vec3 q = vP * 2.6, a = abs(n);
            vec3 grain = texture(uGrain, a.x > a.y && a.x > a.z ? q.yz : a.y > a.z ? q.xz : q.xy, uFine).rgb;
            float moss = smoothstep(0.05, 0.62, n.z + (grain.r - 0.5) * 0.9 + sin(vAlong * 37.0 + vP.x * 5.0) * 0.18);
            vec3 c = mix(vec3(0.150, 0.098, 0.060), vec3(0.085, 0.150, 0.022), moss) * exp((mix(grain.g, grain.r, moss) - 0.5) * 2.3);
            if (cold > 0.0) { float a = rime(cold, n.z * 0.42 + 0.62, grain.g * 0.8); c = mix(mix(c, vec3(0.10, 0.12, 0.15), 0.7 * cold), HOAR * (0.55 + 0.85 * grain.r), a); moss *= 1.0 - a; }
            float edge = 1.0 - max(-dot(n, view), 0.0); edge *= edge * edge;
            lit = c * (sky * vLit.x * 1.5 + warm * vLit.y) + c * sky * edge * moss * 0.8;
            lit += c * sparkLight(vP, n, 0.3, 0.0);
            lit += icy(GOLD * 0.05 + c * GOLD * 2.6, cold) * vLit.z * sap * (1.25 - 0.8 * cold); // the light of the sap falls on the roots that hold it
          } else {
            vec4 t = leaf(uLeaves, vUv);
            float face = dot(n, view) < 0.0 ? 1.0 : -1.0; n *= face;
            if (vKind == 3) t.rgb = max(t.rgb, vec3(0.02)) * vec3(2.4, 2.2, 1.4);
            vec3 through = t.rgb * vec3(1.15, 1.25, 0.42);
            if (cold > 0.0) { float a = rime(cold, 0.5 + 0.5 * abs(n.z), 1.0 - smoothstep(0.02, 0.2, t.g)); t.rgb = mix(t.rgb, HOAR * (0.5 + 1.5 * t.g), a); through = mix(through, HOAR * 0.4, a); }
            lit = t.rgb * sky * (0.35 + vLit.x * 1.4) + (t.rgb * max(dot(n, TO_SUN), 0.0) + through * 0.6 * max(-dot(n, TO_SUN), 0.0)) * warm * (0.15 + vLit.y);
            lit += t.rgb * sparkLight(vP, n, 0.25, 0.0) + through * sparkLight(vP, -n, 0.1, 0.0) * 0.7 + t.rgb * GOLD * sap * 0.16 * (1.0 - cold);
          }
          color = vec4(finish(lit, view, d), 1.0);
        }`,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = -1; // close to the eye, so whatever it hides is never painted
    mesh.visible = false;
    this.group.add(mesh);
    const place = { mesh, own, grow: 0, turn: 0, middle: V(f.eye).addScaledVector(V(f.up), f.mid), right: V(f.right), up: V(f.up), half: f.half, touched: 0 };
    place.front = place.right.clone().cross(place.up).normalize();
    own.uTop.value = place.middle.z + f.half[1] * 1.6;
    place.leaves = m.leaves.map((l, k) => this.skill(l, place, k, textures, abc, finish));
    return place;
  }

  /** One skill: a leaf that unfolds, then the words run through its veins as light. */
  skill(l, place, k, textures, abc, finish) {
    const foot = V(l.at), along = V(l.dir).normalize(), facing = place.front.clone().addScaledVector(along, -place.front.dot(along)).normalize();
    if (facing.dot(place.front) < 0) facing.negate();
    const across = facing.clone().cross(along).multiplyScalar(-l.side * -1).normalize();
    if (across.dot(place.up) < 0) across.negate(); // the upper edge is up, whichever side the stalk is on
    facing.addScaledVector(across, 0.24).normalize(); // it looks up a little, to the light
    across.addScaledVector(facing, -across.dot(facing)).normalize();
    const u = {
      uFoot: { value: foot }, uAlong: { value: along }, uAcross: { value: across }, uFacing: { value: facing }, uLength: { value: l.size }, uOpen: { value: 0 }, uLean: { value: 0 }, uSeed: { value: foot.x * 7 + foot.z * 3 },
      uInk: { value: 0 }, uFlash: { value: 0 },
    };
    const g = new THREE.PlaneGeometry(1, 1, 14, 6), p = g.attributes.position, at = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { at[i * 2] = p.getX(i) + 0.5; at[i * 2 + 1] = p.getY(i) * WIDE; }
    g.setAttribute('at', new THREE.BufferAttribute(at, 2));
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...this.common, ...u, uLeaves: { value: textures.leaves } },
      vertexShader: /* glsl */ `
        ${AIR} ${SAP} uniform vec3 uSparkMove; ${SHAPE}
        in vec2 at; out vec2 vAt; out vec3 vN, vP;
        void main() { vAt = at; vP = leafAt(at, 0.0, vN); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
      fragmentShader: /* glsl */ `
        ${AIR} ${SAP} ${SPARK} ${LEAVES} ${FRAME}
        uniform sampler2D uLeaves; uniform float uInk, uFlash, uLean, uOpen;
        in vec2 vAt; in vec3 vN, vP;
        void main() {
          vec4 t = leaf(uLeaves, vec2(${LEAF[0]} + vAt.x * ${LEAF[2]}, ${LEAF[1]} + (0.5 - vAt.y / ${WIDE}) * ${LEAF[3]}));
          vec3 view = vP - uEye; float d = length(view); view /= d;
          vec3 n = normalize(vN) * (dot(vN, view) < 0.0 ? 1.0 : -1.0), sky = vec3(0.60, 0.72, 0.48) * uSky, warm = vec3(1.0, 0.80, 0.47) * sunPatch(vP) * 1.5;
          t.rgb = pow(t.rgb, vec3(1.12)) * 0.92; // a deep green, so the writing stands clear
          vec3 through = t.rgb * vec3(1.15, 1.25, 0.42); float cold = chill(vP);
          if (cold > 0.0) { // the white edge grows inwards, the middle with its writing stays a dark, glassy green
            float mid = length((vAt - vec2(0.52, 0.0)) * vec2(1.75, 4.6)), a = smoothstep(0.0, 0.50, cold * 1.05 - 1.38 + mid * mid * 0.95 + t.g * 1.5);
            float leafy = t.g; t.rgb = mix(mix(t.rgb, vec3(0.020, 0.060, 0.095) * (0.55 + 3.5 * leafy), cold), HOAR * (0.36 + 1.5 * leafy), a); through = mix(through, vec3(0.05, 0.13, 0.20) * (0.3 + leafy) + HOAR * 0.25 * a, cold);
          }
          float bent = 0.65 + 0.35 * n.z, f = 1.0 - max(-dot(view, n), 0.0); f *= f * f;
          vec3 lit = t.rgb * sky * bent * 0.95 + through * warm * max(-dot(n, TO_SUN), 0.0) * 1.1 + t.rgb * warm * max(dot(n, TO_SUN), 0.0) * 0.5;
          lit += sky * (0.03 + 0.22 * f) * smoothstep(0.0, 0.9, reflect(view, n).z) + warm * pow(max(dot(n, normalize(TO_SUN - view)), 0.0), 18.0) * 0.10;
          lit += t.rgb * sparkLight(vP, n, 0.25, 0.0) * 0.7 + through * sparkLight(vP, -n, 0.1, 0.0) * 0.6;
          vec2 e = (vAt - vec2(0.56, 0.0)) * vec2(2.2, 5.5);
          lit += t.rgb * icy(GOLD, cold) * exp(-dot(e, e)) * (uInk * 1.1 + uFlash * 3.0 + uLean * 0.8);
          color = vec4(finish(lit, view, d), 1.0);
        }`,
    }));
    const ink = new THREE.Mesh(this.write(l, abc), new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...this.common, ...u, ...finish.crispUniforms }, ...INK,
      vertexShader: /* glsl */ `
        ${AIR} ${SAP} uniform vec3 uSparkMove; ${SHAPE}
        in vec2 at; in vec3 ink; out vec2 vEdge; out float vOrder; out float vNear, vCold;
        void main() { vec3 n; vec3 p = leafAt(at, 0.006, n); vCold = chill(p); vEdge = ink.xy; vOrder = ink.z; vNear = exp(-distance(p, uSpark.xyz) * 3.0) * min(uSpark.w, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDepth; uniform vec2 uFull, uRange; uniform float uInk, uFlash, uLean, uTime;
        in vec2 vEdge; in float vOrder, vNear, vCold; out vec4 color;
        void main() {
          if (uRange.x / (uRange.y - (texture(uDepth, gl_FragCoord.xy / uFull).r * 2.0 - 1.0)) < 1.0 / gl_FragCoord.w - 0.09) discard;
          float r = length(vEdge), w = fwidth(r) * 0.8, now = uInk * 1.12 - vOrder, there = smoothstep(0.0, 0.03, now), tip = there * exp(-max(now, 0.0) * 14.0) * step(uInk, 0.999);
          float thin = 0.205 + 0.05 * sin(vOrder * 83.0), line = 1.0 - smoothstep(thin - w, thin + w, r), glow = exp(-r * r * 5.5) * (1.0 - smoothstep(0.7, 1.0, r));
          float live = 0.92 + 0.08 * sin(uTime * 2.0 - vOrder * 9.0) + uFlash * 2.2 + uLean * 0.5 + vNear * 0.6 + tip * 3.0;
          color = vec4((vec3(1.0, 0.74, 0.34) * line * 1.25 + vec3(1.0, 0.48, 0.10) * glow * 0.30) * there * live, 1.0);
          color.rgb = mix(color.rgb, vec3(0.62, 0.90, 1.12) * dot(color.rgb, vec3(0.55, 0.45, 0.1)), vCold);
        }`,
    }));
    mesh.frustumCulled = ink.frustumCulled = mesh.visible = ink.visible = false;
    mesh.renderOrder = -1;
    ink.renderOrder = 6;
    this.group.add(mesh);
    finish.crisp.add(ink);
    return { u, mesh, ink, foot, along, across, facing, size: l.size, open: 0, ink01: 0, lean: 0, flash: 0, k };
  }

  /** The words as thin lines of light, from the same alphabet the roots follow. */
  write({ text, side }, abc) {
    const GAP = 0.27, SPACE = 0.46, wide = (s) => [...s].reduce((x, c) => x + (c === ' ' ? SPACE : abc[c][0] + GAP), -GAP);
    const cap = Math.min(0.074, 0.62 / Math.max(...text.map(wide))), high = cap * (text.length * 1.62 - 0.62), all = text.join('').length;
    const at = [], ink = [], index = [];
    let done = 0;
    text.forEach((line, row) => {
      let x = -wide(line) * cap / 2;
      const y = high / 2 - cap - row * cap * 1.62;
      for (const c of line) {
        if (c !== ' ') {
          const [w, strokes] = abc[c];
          strokes.forEach((s, j) => {
            const R = 0.21, q = s.map(([a, b]) => [a, b]), n = q.length; // R: half the ribbon, wide enough for its glow
            const push = (k, extend) => {
              const a = q[Math.max(0, k - 1)], b = q[Math.min(n - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l;
              for (const e of [-1, 1]) {
                const px = x + (q[k][0] + tx * R * extend - ty * R * e) * cap, py = y + (q[k][1] + ty * R * extend + tx * R * e) * cap;
                at.push(side < 0 ? 0.565 + px : 0.435 - px, py); // the stalk may be on the other side, the words still run the same way
                ink.push(e, extend, (done + (j + k / n) / strokes.length) / all);
              }
            };
            const base = at.length / 2;
            push(0, -1);
            for (let k = 0; k < n; k++) push(k, 0);
            push(n - 1, 1);
            for (let k = 0; k <= n; k++) { const o = base + k * 2; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
          });
          x += (w + GAP) * cap;
        } else x += SPACE * cap;
        done++;
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('at', new THREE.Float32BufferAttribute(at, 2));
    g.setAttribute('ink', new THREE.Float32BufferAttribute(ink, 3));
    g.setIndex(index);
    return g;
  }

  /** Everything visible once, so nothing has to be prepared later. */
  show(all) { for (const p of this.places) { p.mesh.visible = all; p.own.uGrow.value = all ? 1 : 0; for (const l of p.leaves) { l.mesh.visible = l.ink.visible = all; l.u.uOpen.value = l.u.uInk.value = all ? 1 : 0; } } }

  /** `at`: where in the story we are. Titles grow as the visitor arrives and draw back as they leave. */
  update(dt, at, ready) {
    this.places.forEach((p, i) => {
      const d = at - i, want = (d < 0 ? ease(-0.44, -0.04, d) : i === LAST ? 1 : 1 - ease(0.10, 0.42, d)) * (i ? 1 : ready); // the last title stays, and freezes
      p.grow += Math.max(-dt * 1.5, Math.min(dt * 0.62, want - p.grow));
      const on = p.grow > 0.004;
      p.mesh.visible = on;
      if (!on) { p.touched = 0; p.own.uTouch.value.forEach((t) => (t.w = -1)); }
      p.own.uGrow.value = p.grow;
      p.own.uGlow.value += (ease(0.70, 1, p.grow) - p.own.uGlow.value) * (1 - Math.exp(-dt * 2.6));
      for (const t of p.own.uTouch.value) if (t.w >= 0) t.w += dt;
      p.leaves.forEach((l) => {
        const out = want > 0.6 && p.grow > 0.80 + l.k * 0.05 ? 1 : 0;
        l.open += (out - l.open) * (1 - Math.exp(-dt * (out ? 2.8 : 5.5)));
        l.ink01 = out && l.open > 0.62 ? Math.min(1, l.ink01 + dt / 1.1) : Math.max(0, l.ink01 - dt * 4);
        l.lean += ((this.over === l ? 1 : 0) - l.lean) * (1 - Math.exp(-dt * 7));
        l.flash *= Math.exp(-dt * 1.9);
        l.mesh.visible = l.ink.visible = l.open > 0.01;
        l.u.uOpen.value = l.open; l.u.uInk.value = l.ink01; l.u.uLean.value = l.lean; l.u.uFlash.value = l.flash;
      });
    });
  }

  /** What of the writing lies under the cursor, if anything: { distance, leaf }. */
  under(ray) {
    let best = null;
    for (const p of this.places) {
      if (p.grow < 0.6) continue;
      const cut = (point, normal) => { const k = ray.direction.dot(normal); return Math.abs(k) < 0.05 ? -1 : q.copy(point).sub(ray.origin).dot(normal) / k; };
      let t = cut(p.middle, p.front);
      if (t > 0) { q.copy(ray.origin).addScaledVector(ray.direction, t).sub(p.middle); if (Math.abs(q.dot(p.right)) < p.half[0] * 1.04 && Math.abs(q.dot(p.up)) < p.half[1] * 1.08) best = { distance: t, place: p, leaf: null }; }
      for (const l of p.leaves) {
        if (l.open < 0.7) continue;
        t = cut(l.foot, l.facing);
        if (t <= 0 || (best && best.distance < t)) continue;
        q.copy(ray.origin).addScaledVector(ray.direction, t).sub(l.foot);
        const x = q.dot(l.along) / l.size, y = q.dot(l.across) / l.size;
        if (x > 0.05 && x < 1 && Math.abs(y) < WIDE * 0.46) best = { distance: t, place: p, leaf: l };
      }
    }
    return best;
  }

  /** Buds near this spot open, one after the other. */
  touch(place, at) { place.own.uTouch.value[place.touched++ % TOUCHES].set(at.x, at.y, at.z, 0); }
}
const q = new THREE.Vector3();
