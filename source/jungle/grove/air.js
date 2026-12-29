import * as THREE from 'three';
import { AIR, air, TO_SUN } from './shared.js';
import { MIRROR_LAYER } from './grove.js';

// Where the sun really gets through the leaves: the same openings that light the path-traced picture.
const OPENINGS = [[0.2, 3.2, 1.0, 1.0], [-2.2, 3.4, 0.8, 0.9], [2.4, 2.6, 0.8, 0.3], [-0.3, -1.6, 0, 0.9], [3.6, 0.6, 0.3, 0.4], [1.2, 5.0, 5.0, 0.4], [-4.6, 1.0, 0.5, 1.0], [1.0, 0.8, 0.3, 0.5], [5.5, 3.5, 1.0, 0.45]];
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };

/** Light shafts stand in the forest where Blender's sun comes through. They are soft, so the small glow picture is enough for them. */
export function createSunbeams(noise, distance) {
  const place = [], uv = [], look = [], index = [];
  OPENINGS.forEach(([x, y, z, power], i) => {
    for (let k = 0; k < (i % 2 ? 1 : 2); k++) {
      const b = place.length / 3, w = (k ? 0.75 : 1.7) * (0.8 + ((i * 7) % 5) * 0.12), off = k ? 0.35 : 0;
      for (const [u, v] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { place.push(x + off, y, z); uv.push(u, v); look.push(w, i * 0.37 + k * 0.19, power * (k ? 0.75 : 0.5)); }
      index.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('look', new THREE.Float32BufferAttribute(look, 3));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { ...air, uNoise: { value: noise }, uDistance: distance }, ...ADD, depthTest: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${AIR}
      in vec3 look;
      out vec2 vUv; out float vSeed, vPower, vFar; out vec4 vClip;
      void main() {
        vec3 foot = position, p = foot + TO_SUN * (uv.y * 13.0 - 0.4);
        vec3 side = normalize(cross(TO_SUN, p - uEye));
        p += side * uv.x * look.x * (1.0 + uv.y * 0.5);
        vUv = uv; vSeed = look.y; vPower = look.z * dot(sunPatch(foot), vec3(0.4, 0.4, 0.2));
        vFar = distance(p, uEye); vClip = gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      uniform sampler2D uNoise, uDistance;
      in vec2 vUv; in float vSeed, vPower, vFar; in vec4 vClip;
      out vec4 color;
  // Four distances at once, prepared by finish.js: a single look would flicker with every leaf that moves.
  float free(vec2 uv, float d, float a, float b) { return dot(smoothstep(vec4(a), vec4(b), texture(uDistance, uv) - d), vec4(0.25)); }
      void main() {
        float body = 1.0 - vUv.x * vUv.x;
        float rays = texture(uNoise, vec2(vUv.x * 0.21 + vSeed + uTime * 0.0035, vUv.y * 0.012 + vSeed)).b;
        float dust = texture(uNoise, vec2(vUv.x * 0.5 + vSeed, vUv.y * 1.6 - uTime * 0.008) ).b;
        float a = body * body * body * smoothstep(0.22, 0.95, rays) * (0.55 + 0.75 * dust) * smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.42, 1.0, vUv.y));
        // A shaft passes behind whatever stands in front of it, and thins out where the lens would dive into it.
        a *= free(vClip.xy / vClip.w * 0.5 + 0.5, vFar, -0.4, 0.8) * smoothstep(0.6, 3.0, vFar);
        color = vec4(vec3(1.0, 0.86, 0.55) * uWarm * a * vPower * 1.15, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** Pollen and tiny insects: invisible in the shade, sparks of light inside a sunbeam. */
export function createPollen(pixelHeight, count = 420) {
  const pos = [], seed = [];
  let s = 7;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < count; i++) {
    if (i < count * 0.6) { // most of them drift where there is light to catch
      const [x, y, z] = OPENINGS[i % OPENINGS.length], t = rnd() * 5.5;
      pos.push(x + TO_SUN.x * t + (rnd() - 0.5) * 1.6, y + TO_SUN.y * t + (rnd() - 0.5) * 1.6, z + TO_SUN.z * t + 0.1);
    } else pos.push(-5 + rnd() * 11, -5 + rnd() * 9, 0.15 + rnd() * 4);
    seed.push(rnd() * 6.28, 0.5 + rnd() * rnd());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 2));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { ...air, uPixels: pixelHeight }, ...ADD,
    vertexShader: /* glsl */ `
      ${AIR}
      uniform float uPixels;
      in vec2 seed;
      out float vLight;
      const vec3 OPEN[${OPENINGS.length}] = vec3[](${OPENINGS.map(([x, y, z]) => `vec3(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`).join(', ')});
      void main() {
        vec3 p = position;
        float t = uTime * 0.16 + seed.x;
        p += vec3(sin(t * 1.3 + seed.x) + 0.4 * sin(t * 3.1), cos(t * 0.9 + seed.x * 2.0), sin(t * 1.1 + seed.x * 3.0) * 0.7) * 0.38;
        float lit = 0.0;
        for (int i = 0; i < ${OPENINGS.length}; i++) { vec3 d = p - OPEN[i]; d -= TO_SUN * dot(d, TO_SUN); lit = max(lit, exp(-dot(d, d) * 2.6)); }
        vLight = (0.05 + lit * 1.5) * uSunlight * (1.0 - uCold.y) * (0.55 + 0.45 * sin(uTime * 1.7 * seed.y + seed.x * 9.0)) + 0.012 * uSky.y * (1.0 - uCold.y);
        vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.0);
        float size = 0.016 * seed.y * uPixels / max(c.w, 0.4);
        vLight *= smoothstep(0.35, 1.2, c.w) * min(1.0, size * size * 0.35);
        gl_PointSize = clamp(size, 1.6, 26.0);
        gl_Position = c;
      }`,
    fragmentShader: /* glsl */ `
      in float vLight; out vec4 color;
      void main() { vec2 q = gl_PointCoord - 0.5; float a = exp(-dot(q, q) * 16.0) - 0.02; color = vec4(vec3(1.0, 0.86, 0.55) * max(a, 0.0) * vLight, 1.0); }`,
  }));
  points.renderOrder = 8;
  points.frustumCulled = false;
  return points;
}

/** Whatever is left between the trees: the air itself. */
export function createBackdrop() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { ...air, uUnproject: { value: new THREE.Matrix4() } }, depthWrite: false,
    vertexShader: 'uniform mat4 uUnproject; uniform vec3 uEye; out vec3 vDir; void main() { vec4 p = uUnproject * vec4(position.xy, 1.0, 1.0); vDir = p.xyz / p.w - uEye; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `${AIR} in vec3 vDir; out vec4 color; void main() { color = vec4(airLight(normalize(vDir)), 1.0); }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  mesh.layers.enable(MIRROR_LAYER);
  mesh.onBeforeRender = (r, s, camera) => { material.uniforms.uUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); material.uniformsNeedUpdate = true; };
  return mesh;
}
