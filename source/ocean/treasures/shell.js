// The giant shell. Outside grown over like everything in the reef, inside dark mother-of-pearl, and in it the writing.
import * as THREE from 'three';
import { stuff } from './water.js';
import { PAGE } from './page.js';

const vertex = /* glsl */ `
attribute vec2 uv1;
varying vec2 vFan, vSide; varying vec3 vAt;
void main() { vFan = vec2(uv.x, 1. - uv.y); vSide = vec2(uv1.x, 1. - uv1.y); vAt = position; stand(position, normal); }
`;
// The mother-of-pearl. It is worked out once per picture on a small canvas (`NACRE`), as if the shell were spread out flat, and
// then laid into the shell: pearl has no sharp edges, so nobody can tell, and it takes a quarter of the work.
const nacre = /* glsl */ `
uniform vec3 uSkin; // this shell's own shade of pearl
uniform float uRead, uFlash;
vec3 inner(vec3 at, vec2 fan, float light, vec3 N, vec3 V, vec3 a, vec3 b) {
  float v = fan.y, net = dance(vWorld);
  float thick = .42 + v * 1.18 + 1.1 * a.r + .35 * b.g + .25 * abs(fan.x - .5);
  // layer upon layer of pearl, silver at the rim, dark as the deep in the middle
  vec3 n = normalize(N + vec3((a.g - .5) * .42 + (b.r - .5) * .12, (a.b - .5) * .42 + (b.g - .5) * .12, 0.));
  float face = clamp(dot(n, V), 0., 1.), rim = smoothstep(.66, 1., v), edge = smoothstep(.962, .995, v);
  float lines = fract(thick * 9.); lines = smoothstep(0., .5, lines) * smoothstep(1., .5, lines); // it grew layer by layer
  vec3 skin = pearl(face, thick), sky = water(reflect(-V, n));
  float fres = .04 + .96 * pow(1. - face, 4.);
  vec3 c = mix(vec3(.003, .016, .030), vec3(.008, .046, .066), smoothstep(.3, .7, a.r)) * uSkin;
  c += skin * uSkin * (.030 + .030 * lines + .34 * rim * rim + .05 * rim * lines) * (.35 + .65 * light);
  c += vec3(.10, .20, .25) * rim * rim * rim * light;
  c += sky * mix(vec3(1.), skin * 1.7, .7) * (.05 + .34 * rim + .9 * fres) * light;
  c += (.4 + skin) * net * (.10 + .75 * rim) * light;
  c *= .30 + .70 * smoothstep(.02, .42, v);                                                             // dark down in the hinge
  vec3 bark = mix(vec3(.055, .040, .022), vec3(.17, .15, .07), b.r) * (.45 + .8 * lines);                 // the raw lip
  c = mix(c, bark * (.4 + light) * vec3(.8, 1.05, 1.1) + sky * .04, edge * .8);
  c += (skin * .22 + .06) * lamp(vWorld) * light;
  c += (skin * .6 + .25) * mix(uGlowColor, vec3(1., .62, .30), .35) * uFlash * .55 * (.4 + rim) * (1. - .55 * uRead * (1. - rim)); // light wells up while it opens
  return c + glow(vWorld, N) * (skin + .2);
}
vec3 inner(vec3 at, vec2 fan, float light, vec3 N, vec3 V) {
  return inner(at, fan, light, N, V, textureLod(uNoise, at.xy * .23 + at.z * .2, 3.).rgb, textureLod(uNoise, at.xy * .8 + .37, 2.).rgb);
}
`;
const NACRE = { x: -1.06, y: -.06, w: 2.12, h: 1.86, wide: 576, high: 504 };
const spread = {
  vertex: /* glsl */ `
attribute vec2 uv1; varying vec2 vFan, vSide; varying vec3 vAt;
void main() { vFan = vec2(uv.x, 1. - uv.y); vSide = vec2(uv1.x, 1. - uv1.y); vAt = position; stand(position, normal); gl_Position = vec4((position.xy - vec2(${NACRE.x.toFixed(3)}, ${NACRE.y.toFixed(3)})) / vec2(${NACRE.w.toFixed(3)}, ${NACRE.h.toFixed(3)}) * 2. - 1., 0., 1.); }`,
  fragment: /* glsl */ `
varying vec2 vFan, vSide; varying vec3 vAt; ${nacre}
void main() { if (vSide.x < .35) discard; gl_FragColor = vec4(inner(vAt, vFan, vSide.y, normalize(vNormalW), normalize(cameraPosition - vWorld)), 1.); }`,
};

const fragment = /* glsl */ `
varying vec2 vFan, vSide; varying vec3 vAt;
uniform sampler2D uPage, uGrain, uNacre;
uniform vec4 uRow; // the row under the cursor: from, to (height in the shell), how much
${nacre}
void main() {
  vec3 N = normalize(vNormalW), V = normalize(cameraPosition - vWorld), c = vec3(0.);
  float inside = smoothstep(.35, .65, vSide.x), light = vSide.y, v = vFan.y, solid = 1.;
  #ifdef LID
  if (inside > 0.) c = inner(vAt, vFan, light, N, V);
  #else
  c = textureLod(uNacre, (vAt.xy - vec2(${NACRE.x.toFixed(3)}, ${NACRE.y.toFixed(3)})) / vec2(${NACRE.w.toFixed(3)}, ${NACRE.h.toFixed(3)}), 0.).rgb;

  // ── the writing: pale pearl and gold, laid into the dark
  vec2 at = (vAt.xy - vec2(${PAGE.x.toFixed(3)}, ${PAGE.y.toFixed(3)})) / vec2(${PAGE.w.toFixed(3)}, ${PAGE.h.toFixed(3)}), ink = texture2D(uPage, at).rg;
  if (inside > .5 && at.y > 0. && at.y < 1.) {
    vec2 halo = textureLod(uPage, at, 4.6).rg;
    if (halo.r + halo.g > .004) {
      solid = 0.; // tells the last step that fine writing stands here, which must not be smoothed
      float here = smoothstep(0., .22, uRead * 1.35 - (1. - at.y) - .10 * textureLod(uNoise, vAt.xy * .23, 3.).r); // it lights up from the top
      float front = here * (1. - here) * 4.;
      float near = lamp(vWorld), row = uRow.z * smoothstep(uRow.x - .012, uRow.x + .012, vAt.y) * smoothstep(uRow.y + .012, uRow.y - .012, vAt.y);
      c *= 1. - .45 * smoothstep(.02, .4, halo.r + halo.g) * here; // a little darker around the letters
      vec3 skin = pearl(.95, .6 + vAt.x * .9 + vAt.y * .7), white = mix(vec3(.80, .93, .97), vec3(.75) + .5 * skin, .35), gold = vec3(1., .74, .36) * (.75 + .5 * skin.r);
      float lit = (.90 + .35 * near + .25 * row + 1.2 * front) * here;
      c = mix(c, white * lit, ink.r * min(1., lit));
      c = mix(c, gold * lit * 1.05, ink.g * min(1., lit));
      c += (vec3(.10, .42, .55) * halo.r + vec3(.55, .32, .08) * halo.g) * (.10 + .55 * near + .55 * row + 1.6 * front) * here;
    }
  }
  #endif

  // ── outside
  if (inside < 1.) {
    vec3 b = textureLod(uNoise, vAt.xy * .8 + .37, 2.).rgb, m = textureLod(uNoise, vAt.xy * .55 + vAt.z * .3, 1.).rgb, g = textureLod(uGrain, vFan * vec2(2.2, 1.6), 1.).rgb, g2 = textureLod(uGrain, vFan * vec2(5.1, 3.7) + .4, 1.5).rgb;
    float grow = smoothstep(.38, .62, m.g * .6 + m.r * .4 + .18 * (1. - v) - .10 * light); // what settled on it
    float band = .5 + .5 * sin(v * 34. + 5. * m.r);
    vec3 shell = mix(vec3(.30, .20, .17), vec3(.62, .55, .44), band * .6 + .4 * m.g) * mix(vec3(1.), vec3(1.1, .75, .72), m.b);
    vec3 o = mix(shell, mix(g, g2, .4) * vec3(.9, 1.15, 1.), grow * .85);
    float sun = max(0., dot(N, SUN));
    o *= vec3(.10, .30, .46) + vec3(.55, .85, .95) * (sun * light * (.8 + 1.6 * dance(vWorld)));
    o *= .25 + .75 * light;
    o += water(reflect(-V, N)) * .03 * light + glow(vWorld, N) * .6;
    c = mix(o, c, inside);
  }
  gl_FragColor = vec4(haze(c, vDepth), solid);
}
`;

export function makeShell(globals, site, models, own) {
  const group = new THREE.Group(), canvas = new THREE.WebGLRenderTarget(NACRE.wide, NACRE.high, { depthBuffer: false });
  const uNacre = { value: canvas.texture };
  const valves = ['back', 'lid'].map((name, i) => {
    const mesh = new THREE.Mesh(models[name], stuff(globals, site, { vertex, fragment, own: { ...own, uNacre }, defines: i ? { LID: 1 } : {} }));
    mesh.renderOrder = -3; // what stands in front is drawn first, then nothing is worked out behind it
    group.add(mesh);
    return mesh;
  });
  valves[1].scale.z = -1;
  // the same valve once more, spread out flat
  const flat = new THREE.Mesh(models.back, stuff(globals, site, { ...spread, own, side: THREE.DoubleSide, depthTest: false, depthWrite: false })), stage = new THREE.Scene(), lip = new THREE.Color(.05, .06, .05);
  flat.frustumCulled = flat.matrixAutoUpdate = flat.matrixWorldAutoUpdate = false;
  stage.matrixWorldAutoUpdate = false;
  stage.add(flat);
  // half of it in this picture, the other half in the next: `half` = 0 or 1, without it all at once
  const paint = (renderer, camera, half) => {
    canvas.scissorTest = half !== undefined;
    canvas.scissor.set(0, half ? NACRE.high / 2 : 0, NACRE.wide, NACRE.high / 2);
    flat.matrixWorld.copy(valves[0].matrixWorld);
    renderer.getClearColor(was);
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(canvas);
    renderer.setClearColor(lip, 1);
    renderer.clear();
    renderer.render(stage, camera);
    renderer.setClearColor(was, alpha);
  };
  return { group, back: valves[0], lid: valves[1], paint, stage };
}
const was = new THREE.Color();
