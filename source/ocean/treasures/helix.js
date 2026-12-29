// The Helix Utility: a nautilus, sawn in half. It turns with the wheel of the mouse, and signals run through its chambers.
import * as THREE from 'three';
import { stuff } from './water.js';

const vertex = /* glsl */ `
attribute vec2 uv1, uv2;
varying vec2 vCoil; varying float vKind, vLight, vRoom;
void main() { vCoil = vec2(uv.x, 1. - uv.y); vKind = uv1.x; vLight = 1. - uv1.y; vRoom = uv2.x * 64. - 1.; stand(position, normal); }
`;
const fragment = /* glsl */ `
varying vec2 vCoil; varying float vKind, vLight, vRoom;
uniform float uHead, uPower, uOpen;
void main() {
  vec3 N = normalize(vNormalW), V = normalize(cameraPosition - vWorld);
  if (dot(N, V) < 0.) N = -N;
  float k = vKind * 4., s = vCoil.x, face = clamp(dot(N, V), 0., 1.), net = dance(vWorld), sun = max(0., dot(N, SUN));
  vec3 a = textureLod(uNoise, vec2(s * 5., vCoil.y * .7), 2.).rgb, sky = water(reflect(-V, N)), c;
  vec3 day = vec3(.10, .25, .36) + vec3(.95, .98, 1.) * (sun * 1.1 + .25 * max(0., dot(N, vec3(.3, .1, .95)))) + net * (.3 + sun);
  // signals: a light that runs from the opening to the heart, chamber by chamber
  float d = vRoom - uHead, lit = vRoom < -.5 ? .45 * exp(-uHead * .55) : exp(-d * d * (d > 0. ? 1.6 : .10));
  lit = (.07 + lit * (.95 + uPower)) * uOpen;
  vec3 ember = vec3(1., .58, .20);
  if (k < .5) { // outside: cream with flames
    float flame = sin(s * 118. + 7. * (a.r - .5) + 3.2 * vCoil.y * vCoil.y * 3.), reach = smoothstep(.02, .55, vCoil.y + .35 * a.g - .1);
    float stripe = smoothstep(-.1, .55, flame + .5 * (a.b - .5)) * reach * (1. - smoothstep(.72, .93, s + .1 * (a.g - .5)));
    c = mix(vec3(.80, .72, .58), vec3(.42, .10, .025), stripe * .92) * (.88 + .12 * sin(s * 900.));
    c *= day * (.25 + .75 * vLight);
    c += sky * (.05 + .5 * pow(1. - face, 4.));
  } else {
    float cut = 1. - smoothstep(1.2, 1.8, k), thread = smoothstep(3.6, 3.9, k);
    vec3 skin = pearl(face * .9, a.g * .9 + s * 3.);
    c = mix(vec3(.80, .74, .70), vec3(.55) + .5 * skin, .55);
    c *= mix(day * (.30 + .70 * vLight) + vec3(.03, .10, .16) * (1. - vLight), day, cut * .7);
    c += sky * skin * (.12 + .7 * pow(1. - face, 3.)) * vLight;
    float hall = step(vRoom, -.5); // the great hall in front keeps its pearl, only a breath of the light gets there
    c += ember * min(lit, 1.6) * mix((1.05 - .45 * vLight) * (.55 + .5 * skin.r), .22, cut) * mix(1., .16, hall);
    c = mix(c, vec3(.55, .30, .10) * (.4 + face) + lit * vec3(1.35, .95, .45), thread);
  }
  c += c * vec3(1., .9, .75) * lamp(vWorld) * .8;
  float top = max(c.r, max(c.g, c.b)); if (top > .55) c *= (.55 + .40 * (1. - exp((.55 - top) / .40))) / top; // however bright, its colours stay
  gl_FragColor = vec4(haze(c, vDepth), 1.);
}
`;

export function makeHelix({ globals, site, models }) {
  const own = { uHead: { value: 0 }, uPower: { value: 0 }, uOpen: { value: 1 } };
  const mesh = new THREE.Mesh(models.nautilus, stuff(globals, site, { vertex, fragment, own, side: THREE.DoubleSide }));
  mesh.scale.setScalar(.50);
  const object = new THREE.Group();
  object.add(mesh);
  let turn = 0, speed = 0, head = 0, power = 0;
  site.uGlowColor.value.setRGB(1, .55, .2);
  return {
    object,
    poke() { speed += 9; power = 2.2; },
    update({ time, dt, scroll, x, y, open }) {
      speed += (scroll * 60 - speed) * (1 - Math.exp(-dt * 2.2)); // a flywheel: it takes up the wheel's swing and runs out slowly
      turn += (speed + .10) * dt;
      power += ((Math.min(2, Math.abs(speed) * .5)) - power) * (1 - Math.exp(-dt * 3));
      head += dt * (9 + Math.min(40, Math.abs(speed) * 8));
      if (head > 34) head = -5;
      mesh.rotation.z = -turn;
      object.rotation.set(-.10 - y * .22 + Math.sin(time * .5) * .04, x * .42 + Math.sin(time * .37) * .16 - .30, 0);
      own.uHead.value = head;
      own.uPower.value = power;
      own.uOpen.value = open;
    },
  };
}
