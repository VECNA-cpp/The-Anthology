import * as THREE from 'three';
import { bend, clamp, crown, e, fallen, fov, GO, HIT, LETGO, mix, overSea, RADIUS, way } from '../../src/voyage/dropWay.js';
import { BEAD_V, beadF, ENV, QUAD, Turned, WATER_V, waterF } from '../../src/voyage/water.js';
import { shows } from '../../src/edges.js';

// One Drop, second half: one is inside the drop, it opens into the real Ocean, one falls towards the water, a drop ahead
// hits it, and the way leads over its crown to the place where the Ocean always rests. The first half is played by Snow
// (Snow-Biome/scripts/OneDrop.js), the way and all times are in src/voyage/dropWay.js. Everything is a pure function of f.
const REST = -way(360).z, TOP = overSea(0, 0) - 1; // from the drop's own measure to the Ocean's: x - GO.x, y + TOP, z + REST
const SPOT = new THREE.Vector3(0, -1, GO.z + REST); // where the drop hits the sea
const FINGERS = 17, NU = 101, NV = FINGERS * 16, EDGE = 0.46, SPEED = 0.0262, TAU = Math.PI * 2;
const RAW = 'vec3 grade(vec3 c, vec2 uv) { return c; }'; // the Ocean shows its light as it is
const rand = (n) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };

// ── the sea: the page's own water, only still where the drop will hit, and with rings afterwards ────────────────────
const SEA_U = /* glsl */ `
  uniform vec3 uEye, uSpot; uniform float uAge;
  /** the slope of the rings that run outwards from the splash */
  float rings(float r) { if (uAge <= 0.) return 0.; float front = .05 + .0135 * uAge, w = .07 + .0042 * uAge, x = (r - front) / w; return .62 * smoothstep(1., 14., uAge) * exp(-uAge / 46.) * exp(-x * x) * sin((r - front) * 6.2831853 / (.036 + .0011 * uAge)) * smoothstep(.02, .10, r); }
`;
/** The page's own shader for the water as a function: the same colours, for any place and any slope. */
function seaBody(source) {
  const at = source.indexOf('void main() {'), must = (t, a, b) => { if (!t.includes(a)) throw new Error('the Ocean\'s water has changed: ' + a); return t.replace(a, b); };
  let body = source.slice(at).replace('void main() {', 'vec3 seaAt(vec3 G) {');
  body = must(body, 'vec3 diffuseLight', `if (uAge > 0. || G.y < .9999) { vec2 out_ = vWorldPosition.xz - uSpot.xz; float r = length(out_); G = normalize(G - vec3(out_.x, 0., out_.y) / max(r, .001) * rings(r) * G.y); surfaceNormal = normalize(vec3(surfaceNormal.x * G.y + G.x, max(surfaceNormal.y, .05) * G.y, surfaceNormal.z * G.y + G.z)); }
      vec3 diffuseLight`);
  body = must(body, 'vec3(0.0) - vWorldPosition.xyz', 'uEye - vWorldPosition.xyz'); body = must(body, 'float dist = length(worldToEye);', 'float dist = max(length(worldToEye), 1.0);');
  body = body.slice(0, body.indexOf('gl_FragColor')) + 'return outgoingLight; }';
  return source.slice(0, at) + SEA_U + body;
}

// ── the crown: one skin from the middle of the hollow up the inside, over the rim, down the outside and out to sea ──
// Its places are worked out once per picture, into a small table (one dot for each point of the skin); all passes read them there.
const SKIN_F = /* glsl */ `
  precision highp float; uniform vec4 uCrown; uniform float uAge;
  float rnd(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
  vec3 skin(float u, float a, out float rim) {
    float H = uCrown.x, R = uCrown.y, D = uCrown.z, J = uCrown.w, w = a + .05 * sin(3. * a + 1.) + .035 * sin(5. * a + 2.2), ph = ${FINGERS}. * w, c = .5 + .5 * cos(ph), id = mod(floor(ph / 6.2831853 + .5) + ${FINGERS}., ${FINGERS}.);
    float grown = smoothstep(4., 30., uAge), lane = 1. - .85 * smoothstep(.90, .985, abs(sin(a))), sharp = pow(c, mix(1.5, 7. + 7. * rnd(id + 30.), grown)), amp = grown * (.10 + .50 * rnd(id)) * lane, stand = smoothstep(0., .05, H);
    float low = 1. + .08 * sin(2. * a + .7) + .06 * sin(3. * a + 2.) + .04 * sin(7. * a + 4.) - .07 * grown * (1. - c), Hr = H * low * (1. + amp * sharp), Rr = R * (1. + .05 * sin(2. * a + 2.) + .03 * sin(3. * a)) + H * .26 * amp * sharp, Rb = R * .80, rho = (.0040 + .0014 * sharp * grown) * stand, foot = .009 * stand, r, y; rim = 0.;
    if (u < .22) { float b = u / .22 * 1.5707963; r = (Rb - foot) * pow(sin(b), .85); y = -D * pow(max(cos(b), 0.), .55) + J * exp(-r * r / .0012); } // the hollow, and the jet in its middle
    else if (u < .48 || u > .55) { // up the inside, or down the outside
      float side = u < .5 ? -1. : 1., t = side < 0. ? 1. - pow(1. - (u - .22) / .26, 1.25) : max(0., 1. - (u - .55) / .31); y = Hr * (side < 0. ? t : t * t); if (u > .86) { t = 0.; y = 0.; }
      float s = clamp(y / max(Hr, .0001), 0., 1.), tw = mix(mix(foot, .0026 * stand, smoothstep(0., .6, s)), rho, smoothstep(.90, 1., s)); r = mix(Rb, Rr, pow(s, 1.4)) + side * tw; rim = smoothstep(.86, 1., s);
      if (side > 0.) r += (.035 * exp(-y / .022) + .055 * pow(1. - t, 5.)) * stand;
      if (u > .86) r = mix(r, ${EDGE.toFixed(3)}, pow((u - .86) / .14, 1.6));
    }
    else { float t = 3.14159265 * (1. - (u - .48) / .07); r = Rr + rho * cos(t); y = Hr + rho * sin(t); rim = 1.; }
    a += sharp * sharp * grown * (rnd(id + 50.) - .5) * .10 * smoothstep(.75, 1.25, y / max(H, .0001)); // no finger stands quite straight
    return vec3(cos(a) * r, y, sin(a) * r);
  }
  void main() { vec2 at = floor(gl_FragCoord.xy); float u = at.x / ${NU - 1}., v = at.y / ${NV}. * 6.2831853, rim; vec3 p = skin(u, v - .55 * sin(${FINGERS}. * v) / ${FINGERS}., rim); gl_FragColor = vec4(p, rim); } // more points where the fingers are
`;
const CROWN_V = /* glsl */ `
  precision highp sampler2D; uniform sampler2D tSkin; uniform vec3 uSpot; uniform mat4 uTextureMatrix; varying vec4 vMirrorCoord, vWorldPosition; varying vec3 vN; varying vec4 vWhat; varying float vIn; // wall, rim, turn, height; inside or outside
  vec3 at(int i, int j) { return texelFetch(tSkin, ivec2(clamp(i, 0, ${NU - 1}), (j + ${NV}) % ${NV}), 0).xyz; }
  void main() {
    int i = int(position.x), j = int(position.y); vec4 s = texelFetch(tSkin, ivec2(i, j % ${NV}), 0); vec3 p = s.xyz, n = cross(at(i, j + 1) - at(i, j - 1), at(i + 1, j) - at(i - 1, j)); if (i == 0 || i == ${NU - 1}) n = vec3(0., 1., 0.);
    vN = normalize(n + vec3(0., 1e-12, 0.)); vWhat = vec4(smoothstep(.004, .034, p.y), s.w, position.y / ${NV}. * 6.2831853, p.y); vIn = 1. - smoothstep(.46, .50, position.x / ${NU - 1}.); vWorldPosition = vec4(p + uSpot, 1.); vMirrorCoord = uTextureMatrix * vWorldPosition; gl_Position = projectionMatrix * viewMatrix * vWorldPosition;
  }
`;
const crownF = (sea) => /* glsl */ `
  precision highp float; varying vec3 vN; varying vec4 vWhat; varying float vIn; uniform sampler2D tBehind; uniform vec2 uRes; uniform float uNearHalf; uniform vec3 uSunDir, uSunCol; ${ENV}
  ${sea}
  void main() {
    vec2 here = vWorldPosition.xz - uSpot.xz; float nearHalf = step(0., dot(here, cameraPosition.xz - uSpot.xz)) * step(.001, vWhat.x); if (uNearHalf >= 0. && nearHalf != uNearHalf) discard;
    vec3 V = normalize(vWorldPosition.xyz - cameraPosition), N = normalize(vN), G = N; if (dot(N, V) > 0.) N = normalize(N - 1.02 * V * dot(N, V)); float wall = vWhat.x;
    vec3 col = vec3(0.); if (wall < 1.) {
      float hollow = vIn * smoothstep(.999, .80, G.y) * smoothstep(2., 10., uAge); if (hollow < .99) col = seaAt(G); // in the hollow one looks into deep clear water
      if (hollow > 0.) { vec2 m = textureLod(uNormalTexture, vWorldPosition.xz * 1.6 + vWhat.w * 2., 2.).xy * 2. - 1.; vec3 M = normalize(N + vec3(m.x, 0., m.y) * .22); float g = .03 + .97 * pow(1. - clamp(dot(-V, M), 0., 1.), 5.); vec3 deep = mix(vec3(.034, .125, .235), vec3(.055, .240, .410), pow(clamp(dot(M, normalize(vec3(.2, .75, -.6))), 0., 1.), 1.5)); col = mix(col, mix(deep, env(reflect(V, M), 1.), clamp(g + .10, 0., 1.)), hollow); }
    }
    if (wall > 0.) {
      vec2 streak = textureLod(uNormalTexture, vec2(vWhat.z * .55, vWhat.w * .7 - uAge * .004), 2.6).xy + textureLod(uNormalTexture, vec2(vWhat.z * .23 + .3, vWhat.w * 1.3 - uAge * .003), 2.2).xy - 1.; // the skin is never quite smooth
      vec3 side = normalize(vec3(-here.y, 0., here.x)); N = normalize(N + (side * streak.x + vec3(0., streak.y, 0.)) * .34 * (1. - .75 * vWhat.y));
      float c = clamp(dot(-V, N), .02, 1.), f = .02 + .98 * pow(1. - c, 5.); vec2 at = gl_FragCoord.xy / uRes, turn = (viewMatrix * vec4(N, 0.)).xy;
      vec3 thin = textureLod(tBehind, clamp(at - turn * vec2(.045, .075), .002, .998), 0.).rgb; float way = .35 / c * (1. - .6 * smoothstep(0., .10, vWhat.w)) + .12; thin = thin * exp(-vec3(1.5, .55, .28) * way) + vec3(.006, .030, .052) * way;
      vec3 T = refract(V, N, .75), P = N - T * 2. * dot(N, T), O = refract(T, -P, 1.333), round_ = vec3(0.); if (vWhat.y > 0.) { if (dot(O, O) < .01) O = reflect(T, -P); round_ = env(O, .5); }
      vec3 water = mix(mix(thin, round_, vWhat.y * .85), env(reflect(V, N), .6) * 1.1, f); water += uSunCol * (pow(max(dot(reflect(V, N), uSunDir), 0.), 140.) * 1.1 + pow(max(dot(reflect(V, N), uSunDir), 0.), 12.) * .07);
      col = mix(col, water, wall);
    }
    float far = smoothstep(.62, .97, length(here) / ${EDGE.toFixed(3)}); if (far > 0.) col = mix(col, textureLod(tBehind, gl_FragCoord.xy / uRes, 0.).rgb, far); // out there the page's own sea goes on
    gl_FragColor = vec4(col, 1.);
  }
`;

export class SeaDrop {
  /** `page`: { renderer, edges, camera, sea: Scene1, atRest(): is one at the surface, target: the picture it is drawn into, detail(): how much of it is used, screen: { scene, camera, material } that shows it } */
  constructor(page) {
    Object.assign(this, page); this.f = null; this.ready = false;
    this.aim = this.aim.bind(this);
  }

  get on() { return this.f !== null && this.ready; }

  build() {
    const { renderer, sea } = this, size = renderer.getDrawingBufferSize(new THREE.Vector2()), rt = (k, o) => new THREE.WebGLRenderTarget(Math.round(size.x * k), Math.round(size.y * k), { depthBuffer: false, ...o });
    this.B = [rt(1 / 3), rt(1 / 3), rt(1 / 3)]; this.C = rt(0.5, { depthBuffer: true }); this.D = rt(0.84, { depthBuffer: true }); this.sizes = [...this.B.map((b) => [b, 1 / 3]), [this.C, 0.5], [this.D, 0.84]];
    this.cube = new THREE.WebGLCubeRenderTarget(512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.eye = new THREE.CubeCamera(0.1, 400, this.cube); this.eye.position.set(0, -0.35, SPOT.z); this.eye.updateMatrixWorld(true); this.seen = Array(6).fill(-1e9);
    // the page's water learns to be still in one place and to carry rings; at rest all this is nought
    const W = sea.waterMesh.material, S = (this.S = { uEye: { value: new THREE.Vector3() }, uSpot: { value: SPOT }, uAge: { value: 0 }, uStill: { value: 0 } }), body = seaBody(W.fragmentShader); Object.assign(W.uniforms, S); this.restZ = sea.waterMesh.position.z;
    W.vertexShader = 'uniform vec3 uSpot; uniform float uStill;\n' + W.vertexShader.replace('* uAmplitude;', '* uAmplitude * (1. - uStill * (1. - smoothstep(3.2, 14., distance(vWorldPosition.xz, uSpot.xz))));');
    W.fragmentShader = body + '\n void main() { gl_FragColor = vec4(seaAt(vec3(0., 1., 0.)), uOpacity); }'; W.needsUpdate = true;
    const U = (this.U = { uEnv: { value: this.cube.texture }, uTime: { value: 0 }, uRes: { value: size.clone() }, uSunDir: { value: new THREE.Vector3(0.085, 0.298, -1).normalize() }, uSunCol: { value: new THREE.Color(0.86, 0.96, 1.06) }, uSunUp: { value: 0.12 }, uSky: { value: new THREE.Color(0.1, 0.4, 0.7) }, tInside: { value: null }, tBehind: { value: this.C.texture }, uCrown: { value: new THREE.Vector4() }, uCam: { value: new THREE.Matrix4() }, uIceAt: { value: new THREE.Vector2(9, 10) }, uHung: { value: 0 } });
    const mat = (vertexShader, fragmentShader, more = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...U, ...more } });
    this.behind = new THREE.Scene(); this.front = new THREE.Scene(); // what one sees through water, and the water in front of it
    const drop = (scene, extra, more) => { const t = new Turned(56, 72), o = new THREE.Mesh(t.geometry, mat(WATER_V, waterF(RAW, extra), { tShape: { value: t.shape }, uSpan: { value: t.span }, uAxis: { value: new THREE.Vector3() }, uBend: { value: 1.333 }, tBehind: { value: this.target.texture }, ...more })); o.frustumCulled = false; o.userData.turned = t; scene.add(o); return o; };
    // the drop one is in looks at the finished picture where it can: there the world opens as sharp as it is
    this.first = drop(this.front, 'uniform sampler2D tBehind; uniform mat4 uCam; uniform float uFit; vec3 seen(vec3 d, float lod) { vec4 c = uCam * vec4(d, 0.); vec2 u = c.xy / max(c.w, .0001) * .5 + .5, m = min(u, 1. - u); float k = c.w > 0. ? smoothstep(0., .10, min(m.x, m.y)) : 0.; vec3 far = k < 1. ? (lod < .1 ? envFine(d) : env(d, lod)) : vec3(0.); return k > 0. ? mix(far, textureLod(tBehind, u * uFit, 0.).rgb, k) : far; }', { uFit: { value: 1 } }); // uFit: only so much of the finished picture is drawn on
    this.second = drop(this.behind); this.swing(this.first, 0, RADIUS); this.swing(this.second, 0, 0.052);
    // three nets over the same points: what lies behind, the same coarser for what shines through, and the front half
    const p = new Float32Array(NU * (NV + 1) * 3); for (let i = 0, k = 0; i < NU; i++) for (let j = 0; j <= NV; j++) { p[k++] = i; p[k++] = j; p[k++] = 0; } const points = new THREE.BufferAttribute(p, 3); this.skin = new THREE.WebGLRenderTarget(NU, NV, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    const net = (step, seen) => { const idx = [], g = new THREE.BufferGeometry(); for (let i = 0; i < NU - 1; i += step) for (let j = 0; j < NV; j += step) { if (!seen((i + step / 2) / (NU - 1), (j + step / 2) / NV)) continue; const a = i * (NV + 1) + j, b = a + step * (NV + 1); idx.push(a, a + step, b, a + step, b + step, b); } g.setAttribute('position', points); g.setIndex(idx); return g; };
    const rear = (u, v) => !(u > 0.22 && u < 0.47 && v > 0.08 && v < 0.42), nets = [net(1, rear), net(1, (u, v) => u > 0.45 && u < 0.87 && (v < 0.56 || v > 0.94)), net(2, rear)]; this.veiled = new THREE.Scene();
    this.crowns = [this.behind, this.front, this.veiled].map((scene, i) => { const o = new THREE.Mesh(nets[i], new THREE.ShaderMaterial({ vertexShader: CROWN_V, fragmentShader: crownF(body.replace(/texture2D\((uNormalTexture, uv\d|uTexture, [^;]*?distortion)\)/g, 'textureLod($1, 0.)')), // read plainly: else the graphics chip works out all branches for every dot
      uniforms: { ...W.uniforms, ...U, tSkin: { value: this.skin.texture }, tBehind: { value: i === 1 ? this.C.texture : this.B[0].texture }, uNearHalf: { value: i === 1 ? 1 : 0 } } })); o.frustumCulled = false; scene.add(o); return o; });
    this.beads = [this.behind, this.front].map((scene) => { const o = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), mat(BEAD_V, beadF(RAW)), 80); o.frustumCulled = false; scene.add(o); return o; }); this.spray();
    const flat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false }); this.flat = new THREE.Scene(); this.flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.sheet.frustumCulled = false; this.flat.add(this.sheet);
    this.shape = flat(SKIN_F, { uCrown: U.uCrown, uAge: S.uAge });
    this.shrink = flat('varying vec2 vUv; uniform sampler2D t; uniform vec2 uPx; uniform float uFit; void main() { vec3 c = vec3(0.); for (int i = 0; i < 4; i++) c += texture2D(t, vUv * uFit + uPx * vec2(i < 2 ? -.5 : .5, i == 0 || i == 2 ? -.5 : .5)).rgb; gl_FragColor = vec4(c * .25, 1.); }', { t: { value: this.target.texture }, uPx: { value: new THREE.Vector2() }, uFit: { value: 1 } });
    this.disc = flat('varying vec2 vUv; uniform sampler2D t; uniform vec2 uR; uniform float uN; void main() { vec3 c = textureLod(t, vUv, 0.).rgb; int n = int(uN); for (int i = 1; i <= n; i++) { float k = float(i), a = k * 2.39996323; c += textureLod(t, vUv + uR * sqrt(k / uN) * vec2(cos(a), sin(a)), 0.).rgb; } gl_FragColor = vec4(c / (uN + 1.), 1.); }', { t: { value: null }, uR: { value: new THREE.Vector2() }, uN: { value: 30 } });
    this.blend = flat('varying vec2 vUv; uniform sampler2D tA, tB; uniform float uSoft, uFit; void main() { vec3 c = texture2D(tB, vUv).rgb; if (uSoft < .999) c = mix(texture2D(tA, vUv * uFit).rgb, c, uSoft); gl_FragColor = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255. * uSoft, 1.); }', { tA: { value: this.target.texture }, tB: { value: this.B[2].texture }, uSoft: { value: 0 }, uFit: this.shrink.uniforms.uFit });
    // the splash is drawn without smooth edges, that would cost as much as all the rest; this finds the edges afterwards
    this.smooth = flat(`varying vec2 vUv; uniform sampler2D t; uniform vec2 uPx; float l(vec3 c) { return dot(c, vec3(.3, .55, .15)); }
      void main() { vec3 m = texture2D(t, vUv).rgb; float a = l(texture2D(t, vUv - uPx).rgb), b = l(texture2D(t, vUv + uPx * vec2(1., -1.)).rgb), c = l(texture2D(t, vUv + uPx * vec2(-1., 1.)).rgb), d = l(texture2D(t, vUv + uPx).rgb), k = l(m), lo = min(k, min(min(a, b), min(c, d))), hi = max(k, max(max(a, b), max(c, d)));
        if (hi - lo > max(.012, hi * .07)) { vec2 w = vec2(-((a + b) - (c + d)), (a + c) - (b + d)); float r = max((a + b + c + d) * .03, .004); w = clamp(w / (min(abs(w.x), abs(w.y)) + r), -6., 6.) * uPx; vec3 e = .5 * (texture2D(t, vUv - w * .1667).rgb + texture2D(t, vUv + w * .1667).rgb), g = e * .5 + .25 * (texture2D(t, vUv - w * .5).rgb + texture2D(t, vUv + w * .5).rgb); float q = l(g); m = q < lo || q > hi ? e : g; }
        gl_FragColor = vec4(m, 1.); }`, { t: { value: this.D.texture }, uPx: { value: new THREE.Vector2() } });
    this.ready = true;
  }

  /** The round shape of a free drop, a little longer or flatter. */
  swing(o, k, size) { const n = 56, r = new Float32Array(n), y = new Float32Array(n); for (let j = 0; j < n; j++) { const t = Math.PI * (1 - j / (n - 1)), c = Math.cos(t), v = size * (1 + k * (1.5 * c * c - 0.5)); r[j] = j === 0 || j === n - 1 ? 0 : v * Math.sin(t); y[j] = v * c; } o.userData.turned.set(r, y); }

  /** The tip of a finger, exactly as the shader draws it. [radius, height] */
  tip(i, a, d) { const c = crown(HIT + d), amp = e(4, 30, d) * (0.10 + 0.50 * rand(i)) * (1 - 0.85 * e(0.90, 0.985, Math.abs(Math.sin(a)))); return [c.r * (1 + 0.05 * Math.sin(2 * a + 2) + 0.03 * Math.sin(3 * a)) + c.h * 0.26 * amp, c.h * (1 + 0.08 * Math.sin(2 * a + 0.7) + 0.06 * Math.sin(3 * a + 2) + 0.04 * Math.sin(7 * a + 4)) * (1 + amp)]; }

  /** Every drop that flies: from the tips of the crown, where it swells first, and the fine ones of the first moment. */
  spray() {
    this.flying = []; const at = (a) => a + 0.05 * Math.sin(3 * a + 1) + 0.035 * Math.sin(5 * a + 2.2);
    for (let i = 0; i < FINGERS; i++) {
      let a = (i / FINGERS) * TAU; for (let k = 0; k < 12; k++) a -= at(a) - (i / FINGERS) * TAU; if (Math.abs(Math.sin(a)) > 0.93) continue; const lean = (rand(i + 50) - 0.5) * 0.10;
      [[10 + 16 * rand(i + 40), 1], [24 + 18 * rand(i + 60), 0.74]].forEach(([t0, s], j) => { const [r0, h0] = this.tip(i, a, t0), [r1, h1] = this.tip(i, a, t0 - 1); this.flying.push({ i, a0: a, a: a + lean * e(4, 30, t0), t0, r0, h0, out: r0 - r1 + 0.0008 + 0.0012 * rand(i + 20 + j), up: Math.max(0.0012, h0 - h1) + 0.0012 + 0.0022 * rand(i + 80 + j), s: (0.0040 + 0.0040 * rand(i + 100)) * s, g: 0.00017 }); });
    }
    for (let i = 0; i < 42; i++) this.flying.push({ a: TAU * rand(i + 200), t0: 1 + 3 * rand(i + 300), r0: 0.045, h0: 0.004, out: 0.0035 + 0.010 * rand(i + 400), up: 0.0045 + 0.009 * rand(i + 500), s: 0.0010 + 0.0022 * rand(i + 600) ** 3 + 0.0006, g: 0.00030 });
  }

  /** After a rehearsal: what the drop reflects was only played, not drawn. */
  forget() { if (this.ready) this.seen.fill(-1e9); }

  /** Put the journey to f, or give the page back with null. */
  at(f) {
    if (!this.ready && f === null) return; if (!this.ready) this.build();
    if (f === null || f >= 360) { if (this.f !== null) { this.f = null; this.leave(); } return; }
    if (this.f === null) { window._flight = this.aim; this.reach(this.restZ + 8); }
    this.f = f;
  }

  leave() { if (window._flight === this.aim) window._flight = null; const { S } = this; S.uEye.value.set(0, 0, 0); S.uAge.value = S.uStill.value = 0; this.reach(this.restZ); }

  /** The sea ends where one normally stands. Moved by whole meshes of its net nobody can see that it moves. */
  reach(z) { const w = this.sea.waterMesh; w.position.z = z; w.updateMatrix(); w.updateMatrixWorld(true); }

  /** The page has just set its resting camera (with its swaying and the mouse); the journey ends exactly there. */
  aim(camera) {
    const f = Math.max(184, this.f), w = way(f), k = e(322, 360, f), q = q1.copy(camera.quaternion);
    camera.position.multiplyScalar(k).add(v1.set(w.x - GO.x, overSea(w.y, f) - 1, w.z + REST)); // both are only added to the way: it leads to the resting place by itself, and pulling towards that place as well made it leap
    q2.setFromEuler(a1.set(w.pitch, w.yaw, 0, 'YXZ')); q3.identity().slerp(q, mix(0.45, 1, k)); camera.quaternion.copy(q2.multiply(q3));
    camera.fov = fov(w.lens); camera.near = mix(0.01, 0.1, e(330, 360, f)); this.soft = ((0.5 * ((w.lens * 0.001) ** 2 / (w.stop * Math.max(0.05, w.focus - w.lens * 0.001)))) / 0.02025) * (1 - e(318, 345, f));
  }

  live(time) {
    const { f, S, U } = this, c = crown(f), d = c.d, y = TOP - fallen(f); S.uStill.value = 1 - e(312, 352, f); S.uAge.value = d > 0 ? Math.max(d, 0.001) : 0;
    S.uEye.value.copy(this.camera.position).multiplyScalar(1 - e(326, 358, f)); U.uTime.value = time; U.uCrown.value.set(c.h, c.r, c.deep, c.jet); for (const o of this.crowns) o.visible = d > 0 && f < 356;
    const n = bend(f); this.first.visible = f < 192.3 && n > 1.0004; this.first.position.set(-GO.x, y, REST); this.first.material.uniforms.uAxis.value.copy(this.first.position); this.first.material.uniforms.uBend.value = n;
    this.second.visible = d < 5; if (this.second.visible) { this.second.position.set(0, y - SPEED * d, SPOT.z); this.second.material.uniforms.uAxis.value.copy(this.second.position); this.swing(this.second, 0.05 * Math.cos((f - LETGO) * 0.33) * Math.exp(-(f - LETGO) / 90), 0.052 * e(188, 200, f)); }
    const n2 = [0, 0], from = this.camera.position; if (d > 0 && f < 352) for (const { i, a0, a, t0, r0, h0, out, up, s, g } of this.flying) {
      const t = d - t0; if (t < (a0 === undefined ? 0 : -9)) continue; let h = h0 + up * t - 0.5 * g * t * t, r = r0 + out * t; if (t < 0) [r, h] = this.tip(i, a0, d); if (h < -s) continue; v1.set(Math.cos(a) * r, h - 1, SPOT.z + Math.sin(a) * r); const near = Math.cos(a) * r * from.x + Math.sin(a) * r * (from.z - SPOT.z) > 0 ? 1 : 0, b = 0.22 * Math.cos(t * 0.7 + a * 5) * Math.exp(-Math.abs(t) / 16) * e(-1, 3, t), k = s * (a0 === undefined ? e(-1.5, 3, t) : e(-9, 0, t));
      this.beads[near].setMatrixAt(n2[near]++, m1.compose(v1, q0, v2.set(k * (1 - b * 0.5), k * (1 + b), k * (1 - b * 0.5))));
    }
    this.beads.forEach((o, i) => { o.count = n2[i]; o.visible = n2[i] > 0; o.instanceMatrix.needsUpdate = true; });
    // water on the lens: after the drop, and after the splash
    const u = this.screen.material.uniforms, a = 0.50 * e(191.5, 193.5, f) * (1 - e(196, 236, f)), b = 0.50 * e(302, 309, f) * (1 - e(309, 346, f)); u.uWet.value = Math.max(a, b); u.uRun.value = f < 240 ? (f - 191) / 26 : 0.2 + (f - 302) / 26;
  }

  /** The world as the drops see it: one of six sides per picture, and only if it is old. */
  mirror(all, time) {
    if (!all && (this.turn = ((this.turn || 0) + 1) % 4)) return; const list = this.seen.map((t, i) => [time - t, i]).filter(([age]) => all || age > 40 || age < 0).sort((a, b) => b[0] - a[0]); if (!list.length) return;
    const { renderer, eye, sea, S } = this, z = sea.waterMesh.position.z, was = [S.uAge.value, S.uStill.value]; if (eye.coordinateSystem !== renderer.coordinateSystem) { eye.coordinateSystem = renderer.coordinateSystem; eye.updateCoordinateSystem(); }
    this.reach(this.restZ + 74); S.uAge.value = 0; S.uStill.value = 1; v3.copy(S.uEye.value); S.uEye.value.copy(eye.position); eye.updateMatrixWorld(true);
    for (const [, i] of all ? list : list.slice(0, 1)) { renderer.setRenderTarget(this.cube, i); renderer.clear(); renderer.render(sea.scene, eye.children[i]); this.seen[i] = time; }
    renderer.setRenderTarget(null); this.reach(z); [S.uAge.value, S.uStill.value] = was; S.uEye.value.copy(v3);
  }

  pass(material, target) { this.sheet.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.flat, this.flatCam); }

  /** Instead of the page's own picture. The camera is already in its place. */
  render(time) {
    const { renderer, camera, sea, target, B, C, U } = this, f = this.f; this.mirror(this.seen[0] < -1e8, time); if (f < 185) return; // nobody can see it yet
    this.live(time); sea.update(time); renderer.autoClear = true; const soft = this.soft, h = camera.aspect, fit = this.detail() * mix(1, 0.62, e(0.003, 0.006, soft)); // what will be blurred need not be sharp first
    target.viewport.set(0, 0, Math.round(target.width * fit), Math.round(target.height * fit)); const part = fit < 1 ? Math.min((Math.round(target.width * fit) - 0.5) / target.width, (Math.round(target.height * fit) - 0.5) / target.height) : 1; this.shrink.uniforms.uFit.value = this.first.material.uniforms.uFit.value = part; renderer.setRenderTarget(target); renderer.render(sea.scene, camera); target.viewport.set(0, 0, target.width, target.height);
    this.shrink.uniforms.uPx.value.set(1 / target.width, 1 / target.height).multiplyScalar(1.3); this.pass(this.shrink, B[0]);
    if (soft > 0.0006) { const d = this.disc.uniforms; d.t.value = B[0].texture; d.uR.value.set(soft / h, soft); d.uN.value = 26; this.pass(this.disc, B[1]); d.t.value = B[1].texture; d.uR.value.multiplyScalar(0.24); d.uN.value = 8; this.pass(this.disc, B[2]); }
    const seen = soft > 0.0006 ? B[2].texture : B[0].texture, u = this.screen.material.uniforms, wet = u.uWet.value > 0.001; this.blend.uniforms.uSoft.value = e(0.0006, 0.004, soft); this.crowns[0].material.uniforms.tBehind.value = this.crowns[2].material.uniforms.tBehind.value = seen; renderer.autoClear = false; const through = f > HIT && f < 295; // later one is inside, and all of it lies ahead
    if (f > HIT) { this.pass(this.shape, this.skin); this.crowns[0].material.uniforms.uNearHalf.value = through ? 0 : -1; this.crowns[1].visible = through; }
    if (through) { // what one sees through the front of the crown: small and coarse is enough
      U.uRes.value.set(C.width, C.height); renderer.setRenderTarget(C); renderer.clear(); this.pass(this.blend, C); renderer.render(this.veiled, camera);
    }
    const splash = (f > HIT && f < 318) || f < 192.3, sharp = !splash && (shows(this.behind) || shows(this.front)), D = splash ? this.D : sharp ? this.edges.begin() : null; renderer.setRenderTarget(D); if (splash) U.uRes.value.set(D.width, D.height); else renderer.getDrawingBufferSize(U.uRes.value); renderer.clear(); U.uCam.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const lens = (picture) => { u.uFromScene.value = picture; u.uFit.value = picture === target.texture ? part : 1; u.uProgress.value = 0; renderer.render(this.screen.scene, this.screen.camera); u.uFromScene.value = target.texture; };
    if (wet && !splash) lens(soft > 0.002 ? seen : target.texture); else this.pass(this.blend, D);
    renderer.render(this.behind, camera); renderer.render(this.front, camera); if (sharp) this.edges.end();
    if (splash) { this.smooth.uniforms.uPx.value.set(1 / D.width, 1 / D.height); if (wet) { renderer.setRenderTarget(null); lens(D.texture); } else this.pass(this.smooth, null); }
    renderer.autoClear = true;
  }

  resize() { if (!this.ready) return; const s = this.renderer.getDrawingBufferSize(this.U.uRes.value); for (const [t, k] of this.sizes) t.setSize(Math.round(s.x * k), Math.round(s.y * k)); }
}
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), a1 = new THREE.Euler(), m1 = new THREE.Matrix4();
