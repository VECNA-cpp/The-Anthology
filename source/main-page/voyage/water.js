import * as THREE from 'three';
import { clamp, mix } from './dropWay.js';

// One Drop: the water itself, the same in both worlds (Snow-Biome/scripts/OneDrop.js and OCEAN-BIOME/scenes/SeaDrop.js).
export const ENV = /* glsl */ `uniform samplerCube uEnv; vec3 env(vec3 d, float lod) { return textureLod(uEnv, d, lod).rgb; }
  vec3 envFine(vec3 d) { vec3 u = normalize(cross(d, vec3(.31, .22, .92))) * .0021, v = cross(d, u); return .25 * (env(d + u * .4 + v, .35) + env(d - u * .4 - v, .35) + env(d + u - v * .4, .35) + env(d - u + v * .4, .35)); }`;
export const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

// ── water: a body turned around an upright axis. The ray is really followed through it to where it leaves again. ────
export const WATER_V = /* glsl */ `
  attribute float aIce; varying vec3 vW, vN; varying float vIce;
  void main() { vIce = aIce; vN = normal; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
/** `grade`: what the page does with its colours; `extra`: a page's own way to look at the world (it may replace `seen`) */
export const waterF = (grade, extra = 'vec3 seen(vec3 d, float lod) { return lod < .1 ? envFine(d) : env(d, lod); }') => /* glsl */ `
  precision highp float; varying vec3 vW, vN; varying float vIce; uniform vec3 uSky;
  uniform sampler2D tShape; uniform vec3 uAxis; uniform vec4 uSpan; uniform vec2 uRes, uIceAt; uniform float uHung, uTime, uSunUp; uniform vec3 uSunDir, uSunCol; uniform sampler2D tInside;
  uniform float uBend; // how strongly it bends the light: 1.333 is water, 1 is nothing at all
  ${ENV} ${grade} ${extra}
  // uSpan: lowest and highest point of the shape, its widest radius, 1 / the scale of the numbers in tShape
  vec2 shape(float y) { return textureLod(tShape, vec2((y - uSpan.x) / (uSpan.y - uSpan.x), .5), 0.).rg * uSpan.w; } // radius squared, and how it changes
  vec3 iceAbove(vec3 d, float lod) { return env(normalize(d * vec3(1., .35, 1.)), lod + 2.) * vec3(.60, .74, .96) + uSunCol * uSunUp * .16 * pow(max(dot(d, uSunDir), 0.), 2.); }
  vec3 world(vec3 d, float lod) { float up = smoothstep(.50, .86, d.y) * uHung; vec3 c = seen(d, lod); return up > 0. ? mix(c, iceAbove(d, lod), up) : c; }
  vec3 leave(vec3 p, out float how) { vec2 s = shape(p.y); return normalize(vec3(p.x, -.5 * s.y, p.z)); }
  void main() {
    vec3 V = normalize(vW - cameraPosition), N = normalize(vN); float see = dot(-V, N); if (see < .02) { N = normalize(N + V * (.02 - see) * -1.); see = .02; }
    float skin = clamp((uBend - 1.) / .333, 0., 1.), f = (.02 + .98 * pow(1. - see, 5.)) * skin; vec3 T = refract(V, N, 1. / uBend), p = vW - uAxis, q; float a = .0006, b = 0., far = uSpan.z * 4.6, st = far / 9., ga = -1e-5, gb = 0.; bool out_ = false;
    for (int i = 0; i < 9; i++) { b = a + st; q = p + T * b; gb = q.y < uSpan.x || q.y > uSpan.y ? 1. : dot(q.xz, q.xz) - shape(q.y).x; if (gb > 0.) { out_ = true; break; } a = b; ga = gb; }
    for (int i = 0; i < 5; i++) { float m = gb < .9 && i > 1 ? mix(a, b, clamp(-ga / (gb - ga), .08, .92)) : .5 * (a + b); q = p + T * m; float gm = q.y < uSpan.x || q.y > uSpan.y ? 1. : dot(q.xz, q.xz) - shape(q.y).x; if (gm > 0.) { b = m; gb = gm; } else { a = m; ga = gm; } }
    q = p + T * (.5 * (a + b)); vec2 s = shape(clamp(q.y, uSpan.x, uSpan.y)); vec3 B = normalize(vec3(q.x, -.5 * s.y, q.z)), T2 = refract(T, -B, uBend); vec3 col;
    if (dot(T2, T2) < .01) col = world(reflect(T, -B), .5); else { float g = .02 + .98 * pow(1. - clamp(dot(T2, B), 0., 1.), 5.); g *= skin; col = mix(world(T2, 0.), world(reflect(T, -B), 1.), g); }
    col = mix(col, iceAbove(T, 1.), smoothstep(uIceAt.x, uIceAt.y, q.y));
    col = mix(col, world(reflect(V, N), .4), f);
    col += uSunCol * uSunUp * pow(max(dot(reflect(V, N), uSunDir), 0.), 900.) * 9. * skin;
    if (vIce > .001) { // higher up it is still ice
      vec3 R = N + .05 * vec3(sin(vW.y * 90. + uTime * 2.), 0., cos(vW.y * 77. + uTime * 1.7)); vec3 D = refract(V, normalize(R), .763); float c = max(texture2D(tInside, vW.xy * 1.7 + D.xy * .1).g - .2, 0.) * 1.5;
      vec3 i = env(D, 1.2) * exp(-vec3(1.34, .72, .22) * .42) ; i = mix(i, uSky * vec3(.66, .85, 1.04), clamp(c, 0., .6)); i += uSunCol * uSunUp * .22 * pow(max(dot(V, uSunDir), 0.), 3.) * vec3(.62, .84, 1.); i = mix(i, env(reflect(V, normalize(R)), 1.), f); col = mix(col, i, vIce);
    }
    gl_FragColor = vec4(grade(col, gl_FragCoord.xy / uRes), 1.);
  }
`;
export const BEAD_V = /* glsl */ `varying vec3 vW, vN; void main() { mat4 m = modelMatrix * instanceMatrix; vN = normalize(mat3(m) * position); vec4 w = m * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const beadF = (grade) => /* glsl */ `
  precision highp float; varying vec3 vW, vN; uniform vec2 uRes; ${ENV} ${grade}
  void main() { vec3 V = normalize(vW - cameraPosition), N = normalize(vN); float c = clamp(dot(-V, N), .02, 1.); vec3 T = refract(V, N, .75), P = N - T * 2. * dot(N, T), O = refract(T, -P, 1.333); if (dot(O, O) < .01) O = reflect(T, -P);
    gl_FragColor = vec4(grade(mix(env(O, 0.), env(reflect(V, N), 0.), .02 + .98 * pow(1. - c, 5.)), gl_FragCoord.xy / uRes), 1.); }
`;

/** A skin of rings around an upright axis: its outline changes with every picture, and the shader knows it too. */
export class Turned {
  constructor(rings, seg = 80) {
    this.rings = rings; this.seg = seg;
    const n = rings * (seg + 1), idx = [];
    this.p = new Float32Array(n * 3); this.n = new Float32Array(n * 3); this.i = new Float32Array(n);
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = (this.geometry = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.n, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aIce', new THREE.BufferAttribute(this.i, 1).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    this.data = new Uint16Array(256 * 4); this.shape = new THREE.DataTexture(this.data, 256, 1, THREE.RGBAFormat, THREE.HalfFloatType); this.shape.minFilter = this.shape.magFilter = THREE.LinearFilter;
    this.span = new THREE.Vector4(); this.turn = Array.from({ length: seg + 1 }, (_, j) => [Math.cos((j / seg) * 2 * Math.PI), Math.sin((j / seg) * 2 * Math.PI)]);
  }

  /** r, y: the outline from below to above; ice(y): how much a place is ice; lump(turn, y): unevenness */
  set(r, y, ice, lump) {
    const { rings, seg, p, n, turn } = this, w = seg + 1;
    for (let i = 0; i < rings; i++) {
      const h = Math.max(0, i - 1), k = Math.min(rings - 1, i + 1), dr = r[k] - r[h], dy = y[k] - y[h], l = Math.hypot(dr, dy) || 1, c = ice ? ice(y[i]) : 0;
      for (let j = 0; j < w; j++) {
        const a = (i * w + j) * 3, [cx, cz] = turn[j], q = lump ? r[i] * (1 + lump(cx, cz, y[i])) : r[i];
        p[a] = cx * q; p[a + 1] = y[i]; p[a + 2] = cz * q;
        if (i === 0 && r[0] === 0) { n[a] = 0; n[a + 1] = -1; n[a + 2] = 0; } else if (i === rings - 1 && r[i] === 0) { n[a] = 0; n[a + 1] = 1; n[a + 2] = 0; } else { n[a] = (cx * dy) / l; n[a + 1] = -dr / l; n[a + 2] = (cz * dy) / l; }
        this.i[i * w + j] = c;
      }
    }
    if (lump) for (let i = 1; i < rings - 1; i++) for (let j = 0; j < w; j++) { // uneven places need their true direction
      const a = (i * w + j) * 3, u = a + w * 3, d = a - w * 3, R = (i * w + ((j + 1) % seg)) * 3, L = (i * w + ((j + seg - 1) % seg)) * 3;
      const ax = p[u] - p[d], ay = p[u + 1] - p[d + 1], az = p[u + 2] - p[d + 2], bx = p[R] - p[L], by = p[R + 1] - p[L + 1], bz = p[R + 2] - p[L + 2];
      const x = ay * bz - az * by, Y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, Y, z) || 1, s = x * p[a] + z * p[a + 2] < 0 ? -1 : 1; n[a] = (s * x) / l; n[a + 1] = (s * Y) / l; n[a + 2] = (s * z) / l;
    }
    for (const k of ['position', 'normal', 'aIce']) this.geometry.attributes[k].needsUpdate = true;
    const y0 = y[0], y1 = y[rings - 1], S = 0.02; let k = 0, wide = 0; const R2 = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const at = y0 + ((y1 - y0) * (i + 0.5)) / 256; while (k < rings - 2 && y[k + 1] < at) k++; const t = clamp((at - y[k]) / (y[k + 1] - y[k] || 1)); R2[i] = mix(r[k] * r[k], r[k + 1] * r[k + 1], t); }
    for (let pass = 0; pass < 3; pass++) { let was = R2[0]; for (let i = 1; i < 255; i++) { const v = R2[i]; if (i > 5 && i < 250) R2[i] = 0.25 * was + 0.5 * v + 0.25 * R2[i + 1]; was = v; } }
    for (let i = 0; i < rings; i++) if (y[i] < y0 + 0.13) wide = Math.max(wide, r[i]);
    const step = (y1 - y0) / 256;
    for (let i = 0; i < 256; i++) { const o = Math.min(5, 1 + Math.min(i, 255 - i)), a = Math.max(0, i - o), b = Math.min(255, i + o); this.data[i * 4] = half(R2[i] / S); this.data[i * 4 + 1] = half((R2[b] - R2[a]) / ((b - a) * step) / S); }
    this.shape.needsUpdate = true; this.span.set(y0, y1, wide, S);
  }
}
export const half = THREE.DataUtils.toHalfFloat;
/** The same outline with its points spread evenly, a little closer at the round end below. */
export function even(r, y, n) {
  const l = [0]; for (let i = 1; i < r.length; i++) l.push(l[i - 1] + Math.hypot(r[i] - r[i - 1], y[i] - y[i - 1])); const R = [], Y = [];
  for (let j = 0, i = 0; j < n; j++) { const at = l[l.length - 1] * (j / (n - 1)) ** 1.5; while (i < l.length - 2 && l[i + 1] < at) i++; const t = clamp((at - l[i]) / (l[i + 1] - l[i] || 1)); R.push(mix(r[i], r[i + 1], t)); Y.push(mix(y[i], y[i + 1], t)); }
  return [R, Y];
}
