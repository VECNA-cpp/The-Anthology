import * as THREE from 'three';

// World units are metres, z is up: the same space the scene was modelled in.
export const SUN = new THREE.Vector3(0.66, -0.42, -0.8).normalize(); // direction the light travels
export const TO_SUN = SUN.clone().negate();

/** Uniforms every material shares, so the whole forest breathes together. */
export const WAVES = 4;
const spark = { value: new THREE.Vector4(0, 0, -50, 0) };
export const air = {
  uTime: { value: 0 },
  uRun: { value: 0 }, // the time of running water: it stands still when it freezes
  uEye: { value: new THREE.Vector3() },
  uSunlight: { value: 0 }, // 0 = clouds over the sun, 1 = full sun
  uSky: { value: new THREE.Vector3(1, 1, 1) }, // how bright the sky is, and its colour at this hour
  uWarm: { value: new THREE.Vector3(1, 1, 1) }, // the colour of the sun at this hour
  uCold: { value: new THREE.Vector3() }, // how far the frost has crept from the spring (metres), how cold the air is, how white
  uMelt: spark, // the living light keeps its surroundings warm
  uFog: { value: 0.034 },
  uSpark: spark, // the living light: where it is, how bright
  uSparkMove: { value: new THREE.Vector3() },
  uWaves: { value: Array.from({ length: WAVES }, () => new THREE.Vector4(0, 0, 0, -100)) }, // where and when the sap was called
  uWavePower: { value: new Float32Array(WAVES) },
  uCalls: { value: 0 }, // 1 while any call is still running
  uGold: { value: 0 }, // how much of the forest is awake: the mist itself begins to glow
  uFine: { value: -1 }, // the forest is drawn smaller than it is shown: textures give the detail of the finished size
  uSap: { value: 0.35 }, // how awake the roots are by themselves
};
let nextWave = 0;
export function callSap(point, power) {
  air.uWaves.value[nextWave].set(point.x, point.y, point.z, air.uTime.value);
  air.uWavePower.value[nextWave] = power;
  air.uCalls.value = 1;
  nextWave = (nextWave + 1) % WAVES;
}

export const AIR = /* glsl */ `
uniform float uTime, uRun, uSunlight, uFog, uFine, uGold;
uniform vec3 uEye, uSky, uWarm, uCold; uniform vec4 uMelt;
const vec3 TO_SUN = vec3(${TO_SUN.toArray().map((v) => v.toFixed(5)).join(', ')});
// Light scattered by the damp air: green in the shade, golden towards the sun.
vec3 airLight(vec3 dir) {
  float s = max(dot(dir, TO_SUN), 0.0);
  float low = 1.0 - smoothstep(-0.1, 0.55, dir.z);
  vec3 shade = mix(mix(vec3(0.200, 0.290, 0.205), vec3(0.036, 0.062, 0.044), low), mix(vec3(0.30, 0.365, 0.44), vec3(0.105, 0.140, 0.185), low), uCold.y) * uSky;
  float sun = min(uSunlight, 0.8 + 0.2 * uSunlight); // when the crown opens, things get brighter, not the haze
  return shade * (0.55 + 0.45 * sun) + vec3(0.150, 0.074, 0.018) * uGold * (0.35 + 0.65 * low) * (1.0 - uCold.y) + vec3(1.25, 0.94, 0.50) * uWarm * (0.022 + 1.0 * s * s * s) * sun * 0.75 + vec3(0.92, 0.97, 1.05) * uCold.z;
}
float clearness(float d) { return exp(-max(d - 6.0, 0.0) * uFog); }
// The same, for a point: morning mist lies in a low sheet over the pool, thicker in slowly drifting places.
float clearness(vec3 p, float d) {
  float a = max(uEye.z, 0.0), b = max(p.z, 0.0), dz = b - a, k = 1.5;
  float low = abs(dz) < 0.02 ? exp(-k * a) : (exp(-k * a) - exp(-k * b)) / (k * dz);
  float drift = 0.75 + 0.5 * sin(p.x * 0.31 + uTime * 0.05) * sin(p.y * 0.27 - uTime * 0.04);
  return clearness(d) * exp(-low * max(d - 1.5, 0.0) * uFog * 1.15 * drift);
}
// Clouds and moving leaves: patches of sun swell and fade, never all at once.
vec3 sunPatch(vec3 p) {
  return uWarm * uSunlight * (0.80 + 0.30 * sin(p.x * 0.55 + uTime * 0.21) * sin(p.y * 0.43 - uTime * 0.17 + p.z * 0.3));
}
// Frost comes out of the spring and creeps on over everything: 0 where it has not arrived yet, 1 where all is frozen.
const vec3 RIME = vec3(0.58, 0.69, 0.82), HOAR = vec3(0.62, 0.71, 0.97); // the second for things in light that the leaves have tinted green
float chill(vec3 p) {
  if (uCold.x <= 0.0) return 0.0;
  float r = length((p - vec3(0.33, 1.22, 0.0)) * vec3(1.0, 1.0, 1.2)) + 0.60 * sin(p.x * 2.1 + 2.0 * sin(p.y * 1.3) + p.z) + 0.40 * sin(p.z * 3.7 + p.y * 2.9 + p.x);
  vec3 m = p - uMelt.xyz;
  return clamp((uCold.x - r) / (1.6 + uCold.x * 0.22), 0.0, 1.0) * (1.0 - 0.9 * min(uMelt.w, 1.0) * exp(-dot(m, m) * 1.3));
}
// It settles on edges and on whatever looks up; in the end nearly everything is white.
float rime(float cold, float up, float grain) { return smoothstep(0.0, 0.40, cold * 1.42 - 0.14 - (1.0 - up) * 1.75 - grain * 0.50); }
vec3 icy(vec3 gold, float cold) { return mix(gold, vec3(0.24, 0.66, 1.10) * dot(gold, vec3(0.5, 0.5, 0.2)), cold); } // even light can freeze
`;

// Sap wakes where the light touches a root, and runs on from there.
export const SAP = /* glsl */ `
uniform vec4 uSpark, uWaves[${WAVES}];
uniform float uWavePower[${WAVES}], uSap, uCalls;
const vec3 GOLD = vec3(1.0, 0.56, 0.16);
// x: how awake the sap is here, y: how strongly a wave is passing right now
vec2 wake(vec3 p, float seed) {
  float climb = length(p - vec3(0.33, 1.22, 0.0));
  float beat = 0.5 + 0.5 * sin(climb * 1.15 - uTime * 0.85 + seed * 5.0);
  vec2 w = vec2(uSap * (0.12 + 0.88 * beat * beat * beat), 0.0);
  vec3 near = p - uSpark.xyz;
  w.x += min(uSpark.w, 1.5) * 1.5 * exp(-dot(near, near) * 2.2);
  if (uCalls > 0.5) for (int i = 0; i < ${WAVES}; i++) {
    float age = uTime - uWaves[i].w;
    if (age > 9.0) continue;
    float behind = age * (3.1 - age * 0.10) - distance(p, uWaves[i].xyz) - seed * 0.7;
    float front = exp(-behind * behind * 5.0), tail = behind > 0.0 ? exp(-behind * 0.55) : 0.0;
    w += vec2(front * 1.5 + tail * 0.9, front) * uWavePower[i] * (1.0 - smoothstep(5.0, 9.0, age));
  }
  return w;
}`;

// The living light, with real shadows: it asks a small map of everything solid whether something stands in between.
export const SPARK = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uSolid;
uniform vec3 uSolidLo, uSolidSize;
float solidAt(vec3 p) { return texture(uSolid, (p - uSolidLo) / uSolidSize).r * 6.375 - 3.2; }
vec3 sparkLight(vec3 p, vec3 n, float wrap, float shadows) {
  vec3 l = uSpark.xyz - p;
  float d2 = dot(l, l);
  if (d2 > 12.25 || uSpark.w < 0.01) return vec3(0.0);
  float d = sqrt(d2), fade = 1.0 - d2 / 12.25;
  l /= d;
  float a = max(dot(n, l) + wrap, 0.0) / (1.0 + wrap) * fade * fade / (d2 + 0.035);
  if (a > 0.004 && shadows > 0.0) {
    float s = 1.0, t = 0.16;
    vec3 o = p + n * 0.10;
    for (int i = 0; i < 5; i++) { if (t > d - 0.12) break; float h = solidAt(o + l * t); s = min(s, 0.5 + 0.5 * h / (0.10 + 0.10 * t)); t += clamp(h, 0.10, 0.5); }
    a *= mix(1.0, smoothstep(0.0, 1.0, max(s, 0.0)), shadows);
  }
  return vec3(1.0, 0.62, 0.25) * a * uSpark.w * 0.42;
}`;

/** Tileable noise, packed as normal.xy, height, finer height. Used by the water, the mist and the sunbeams. */
export function noiseTexture(size = 256) {
  const field = (cells, seed) => {
    const g = new Float32Array(cells * cells);
    let s = seed;
    for (let i = 0; i < g.length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      g[i] = s / 4294967296;
    }
    const at = (a, b) => g[((b + cells) % cells) * cells + ((a + cells) % cells)];
    return (x, y) => {
      const fx = (x / size) * cells, fy = (y / size) * cells, ix = Math.floor(fx), iy = Math.floor(fy);
      const sx = fx - ix, sy = fy - iy, u = sx * sx * (3 - 2 * sx), v = sy * sy * (3 - 2 * sy);
      return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v;
    };
  };
  const octaves = [[field(5, 11), 0.5], [field(11, 7), 0.27], [field(23, 5), 0.15], [field(47, 3), 0.08]];
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = octaves.reduce((t, [f, a]) => t + f(x, y) * a, 0);
  const H = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  const data = new Uint8ClampedArray(size * size * 4), fine = field(31, 91);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    data[i] = 128 + (H(x - 1, y) - H(x + 1, y)) * 1100;
    data[i + 1] = 128 + (H(x, y - 1) - H(x, y + 1)) * 1100;
    data[i + 2] = (H(x, y) - 0.2) * 425;
    data[i + 3] = fine(x, y) * 255;
  }
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
