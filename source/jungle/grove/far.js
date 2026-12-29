import * as THREE from 'three';
import { AIR, air } from './shared.js';
import { MIRROR_LAYER } from './grove.js';

/** The forest too far away to walk to: path traced all around, standing at its true distance, so it still shifts behind the trees. */
export function createFar({ meta, textures }) {
  const group = new THREE.Group(), F = meta.far;
  for (const [i, name] of F.layers.entries()) {
    const nx = 200, ny = 112, g = new THREE.PlaneGeometry(1, 1, nx, ny);
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
      uniforms: { ...air, uMap: { value: textures[`${name}_sky`] }, uSun: { value: textures[`${name}_sun`] }, uDist: { value: textures[`${name}_dist`] }, uFrom: { value: new THREE.Vector3(...F.from) }, uSpan: { value: new THREE.Vector4(...F.span) }, uMax: { value: new THREE.Vector3(F.sky[i], F.sun[i], F.reach) } },
      vertexShader: /* glsl */ `
        uniform sampler2D uDist; uniform vec3 uFrom, uMax; uniform vec4 uSpan; out vec2 vUv; out vec3 vP;
        void main() {
          vUv = vec2(uv.x, 1.0 - uv.y);
          float lon = mix(uSpan.x, uSpan.y, uv.x), lat = mix(uSpan.z, uSpan.w, uv.y), d = textureLod(uDist, vUv, 0.0).r * uMax.z;
          vP = uFrom + vec3(sin(lon) * cos(lat), cos(lon) * cos(lat), sin(lat)) * d;
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${AIR}
        uniform sampler2D uMap, uSun; uniform vec3 uMax; in vec2 vUv; in vec3 vP; out vec4 color;
        void main() {
          vec4 t = texture(uMap, vUv);
          if (t.a < 0.5) discard;
          vec3 s = texture(uSun, vUv).rgb, view = vP - uEye; float d = length(view); view /= d;
          vec3 c = t.rgb * t.rgb * uMax.x * uSky + s * s * uMax.y * sunPatch(vP);
          float cold = chill(vP); if (cold > 0.0) c = mix(c, RIME * uSky * (0.05 + 1.5 * sqrt(dot(c, vec3(0.3, 0.6, 0.1)))) * 0.62, smoothstep(0.05, 0.9, cold));
          float k = clearness(vP, d) * (1.0 - smoothstep(0.38, 0.56, view.z)); // high up they melt into the mist, before their tops would show
          color = vec4(c * k + airLight(view) * (1.0 - k), 1.0);
        }`,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.layers.enable(MIRROR_LAYER);
    group.add(mesh);
  }
  return group;
}
