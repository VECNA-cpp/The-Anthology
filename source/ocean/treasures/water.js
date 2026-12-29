// What all treasures have in common: the water around them, the light that falls through it, the diver's lamp at the cursor.
import * as THREE from 'three';

/** One set of values for everything, so that nothing has to be told twice. */
export const sea = {
  uTime: { value: 0 },
  uCaustics: { value: null },
  uNoise: { value: null },
  uGrain: { value: null },
  uLamp: { value: new THREE.Vector3(0, 0, 99) }, // where the lamp's light falls
  uLampOn: { value: 0 },
  uView: { value: new THREE.Vector2(1 / 720, .2) }, // height of the picture, and how much of the painted background it shows
};

export const WATER = /* glsl */ `
uniform float uTime, fogNear, fogFar, uLampOn, uGlow;
uniform vec3 fogNearColor, fogFarColor, uLamp, uGlowAt, uGlowColor; uniform vec2 uView;
uniform sampler2D uCaustics, uNoise;
const vec3 SUN = vec3(-.33, .90, .28);

// The sea seen in any direction: light from above, dark below. Everything that shines mirrors this.
vec3 water(vec3 d) {
  vec3 c = mix(vec3(.004, .022, .075), vec3(.012, .125, .33), smoothstep(-.75, .2, d.y));
  c = mix(c, vec3(.10, .56, .88), smoothstep(.1, .95, d.y));
  float s = max(0., dot(d, SUN));
  return c + vec3(.55, .88, 1.) * (.5 * pow(s, 9.) + 1.6 * pow(s, 90.));
}
// Light that dances: the waves far above gather it into nets.
float dance(vec3 p) {
  vec2 q = p.xz * .55 + p.y * vec2(.21, .13); float t = uTime * .035;
  float a = texture2D(uCaustics, q + vec2(t, t * .4)).r, b = texture2D(uCaustics, q * .83 + vec2(-t * .9, .37 + t * .5)).r;
  return min(a, b);
}
// The lamp at the cursor: a warm spot of light, one metre wide.
float lamp(vec3 p) { float d = distance(p, uLamp); return uLampOn * exp(-d * d * 7.5); }
// What the treasure itself throws onto its surroundings.
vec3 glow(vec3 p, vec3 n) { vec3 l = uGlowAt - p; float d = dot(l, l); return uGlowColor * uGlow * (.35 + .65 * max(0., dot(n, l * inversesqrt(d)))) / (1. + 5.5 * d); }
// Colours of a thin skin of pearl: they wander with the angle and with how thick the skin is.
vec3 pearl(float angle, float thick) { return .5 + .5 * cos(6.2832 * (vec3(1., 1.19, 1.42) * (1.15 * angle + thick) + vec3(.02, .36, .60))); }
/* light and glass: colour already weighed with how solid it is */
vec4 veil(vec3 c, float a, float depth) { float f = smoothstep(fogNear, fogFar, depth); return vec4(mix(c, mix(fogNearColor, fogFarColor, f) * a, f), a); }
vec3 haze(vec3 c, float depth) {
  float f = smoothstep(fogNear, fogFar, depth); c = mix(c, mix(fogNearColor, fogFarColor, f), f);
  if (depth < 13.) return c;
  float y = .5 + (gl_FragCoord.y * uView.x * 2. - 1.) * uView.y; // far away everything melts into the water painted behind it: nothing ever pops up
  vec3 w = mix(vec3(0.0044, 0.0545, 0.1946), vec3(0.0097, 0.1812, 0.5210), smoothstep(0., .55, y)); w = mix(w, vec3(0.0212, 0.5841, 0.9734), smoothstep(.45, 1., y));
  return mix(c, w, smoothstep(13., 29., depth));
}
`;

export const STAND = /* glsl */ `
varying vec3 vWorld, vNormalW; varying float vDepth;
void stand(vec3 p, vec3 n) {
  vec4 w = modelMatrix * vec4(p, 1.); vWorld = w.xyz; vNormalW = normalize(mat3(modelMatrix) * n);
  vec4 m = viewMatrix * w; vDepth = -m.z; gl_Position = projectionMatrix * m;
}
`;

/** How light and glass are laid over the picture. */
export const CLEAR = { transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide };

/** A material that knows the sea. `own` are its own values; `site` the values of the place where it stands. */
export function stuff(globals, site, { vertex, fragment, own = {}, ...rest }) {
  const { fogNear, fogFar, fogNearColor, fogFarColor } = globals;
  return new THREE.ShaderMaterial({
    vertexShader: STAND + vertex,
    fragmentShader: `varying vec3 vWorld, vNormalW; varying float vDepth;\n${WATER}${fragment}`,
    uniforms: { ...sea, fogNear, fogFar, fogNearColor, fogFarColor, ...site, ...own },
    ...rest,
  });
}
