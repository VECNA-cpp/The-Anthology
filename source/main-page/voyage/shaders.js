// Everything one sees between the jungle and Snow. The clouds come from Blender (Jungle-Blender-Source/v2/voyage.py).
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform vec2 uLens; uniform float uTime;
vec4 rnd(float n) { return fract(sin(vec4(n, n + 17.3, n + 41.7, n + 93.1) * vec4(12.9898, 78.233, 37.719, 93.989)) * 43758.5453); }
`;
const FULL = `${HEAD} out vec2 vUv; void main() { vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(vUv * 2.0 - 1.0, 0.999, 1.0); }`;

// ── clouds: volumes from Blender ─────────────────────
export const puff = [`${HEAD}
layout(location = 0) in vec4 aAt; layout(location = 1) in vec4 aLook; out vec2 vUv; out float vA, vWarm;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; float w = aLook.x, k = aLook.y; vec2 o = mat2(cos(w), sin(w), -sin(w), cos(w)) * c * aAt.w;
  vUv = (vec2(mod(k, 2.0), floor(k * 0.5)) + 0.01 + 0.98 * (c * 0.5 + 0.5)) * 0.5; vA = aLook.z; vWarm = aLook.w;
  gl_Position = vec4((aAt.xy + o) / uLens, aAt.z * 0.5, aAt.z);
}`, `${HEAD}
in vec2 vUv; in float vA, vWarm; out vec4 color; uniform sampler2D uClouds; uniform vec3 uShade, uLight;
void main() { vec2 t = texture(uClouds, vUv).rg; float a = t.g * vA; color = vec4(mix(uShade, uLight, clamp(t.r * 1.15 + vWarm, 0.0, 1.0)) * a, a); }`];

// ── snowflakes that become lines when the flight is fast ────────────────────────────────────────
export const flake = [`${HEAD}
uniform vec3 uMoved, uBefore; uniform float uAmount; uniform vec2 uPixels; out vec2 vAt; out float vA, vLong;
void main() {
  vec4 r = rnd(float(gl_InstanceID) * 1.77 + 11.0); vec3 box = vec3(11.0, 8.0, 10.0); float t = uTime * (0.5 + 0.5 * r.w) + r.x * 30.0;
  vec3 p = mod(r.xyz * box - uMoved + vec3(sin(t), cos(t * 0.8), 0.0) * 0.25 + box * 0.5, box) - vec3(box.xy * 0.5, 0.0), b = p + uBefore; b.z = max(b.z, 0.08);
  vec2 q = p.xy / p.z / uLens, way = (b.xy / b.z / uLens - q) * uPixels * 0.5; float far = min(length(way), uPixels.y * 0.42), size = max((0.004 + 0.008 * r.w * r.w) / p.z / uLens.y * uPixels.y * 0.5, 0.8) * (1.0 + 1.6 * exp(-p.z * 1.2));
  vec2 along = far > 0.5 ? normalize(way) : vec2(0.0, 1.0), c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; float s = far * 0.5; vec2 o = along * (c.y * (size + s) + (far > 0.5 ? s : 0.0)) + vec2(-along.y, along.x) * c.x * size;
  vAt = vec2(c.x, c.y * (size + s) / size); vLong = s / size; float on = step(rnd(float(gl_InstanceID) + 7.0).x, uAmount);
  vA = on * smoothstep(0.35, 1.0, p.z) * (1.0 - smoothstep(6.0, 10.0, p.z)) / (1.0 + vLong * 0.14);
  gl_Position = on > 0.0 && p.z > 0.3 ? vec4(q + o * 2.0 / uPixels, 0.0, 1.0) : vec4(0.0, 0.0, 9.0, 1.0);
}`, `${HEAD}
in vec2 vAt; in float vA, vLong; out vec4 color; uniform vec3 uLight;
void main() { float y = max(abs(vAt.y) - vLong, 0.0), a = max(exp(-(vAt.x * vAt.x + y * y) * 3.0) - 0.05, 0.0) * vA * 0.95; color = vec4(uLight * a, a); }`];

// ── the last word: one world laid over the other, with frost on the lens ────────────────────────────────
export const lay = [FULL, `${HEAD}
in vec2 vUv; out vec4 color; uniform sampler2D uSoft, uFrost; uniform float uGrowth, uAspect, uVeil; uniform vec3 uWhite;
void main() {
  vec4 o = vec4(0.0);
  if (uVeil > -0.5) { o = texture(uSoft, vUv); float v = clamp(uVeil, 0.0, 1.0); o = mix(o, vec4(uWhite, 1.0), v); }
  if (uGrowth > 0.0) {
    vec2 f = vUv; f.y = 1.0 - f.y; f = uAspect > 1.778 ? vec2(f.x, 0.5 + (f.y - 0.5) * 1.778 / uAspect) : vec2(0.5 + (f.x - 0.5) * uAspect / 1.778, f.y);
    vec4 t = texture(uFrost, f); float a = t.g * smoothstep(t.r - 0.02, t.r + 0.10, uGrowth), relief = (t.b - 0.5) * 1.3 - (t.a - 0.5) * 1.6;
    vec3 c = mix(vec3(0.56, 0.70, 0.86), vec3(0.95, 0.98, 1.0), clamp(t.g * 0.85 + relief, 0.0, 1.0)); a = clamp(a * 1.05, 0.0, 0.93); o = o * (1.0 - a) + vec4(c * a, a);
  }
  color = o;
}`];
