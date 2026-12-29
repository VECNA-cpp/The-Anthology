import * as THREE from 'three';
import { AIR, air, SPARK, SAP } from './shared.js';

const RINGS = 10;
export const FALL = { x: 0.33, y: 1.22 }; // where the spring meets the pool

/** The pool: a true mirror of the forest (see finish.js), broken up by whatever touches it. */
export function createPool(noise, common, mirror) {
  const rings = Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -100, 0));
  let next = 0;
  const g = new THREE.PlaneGeometry(26, 17);
  g.translate(0.5, -6.4, 0);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...common, uNoise: { value: noise }, uMirror: { value: mirror.texture }, uMirrorView: mirror.view, uRings: { value: rings } },
    vertexShader: 'out vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      ${AIR} ${SAP} ${SPARK}
      uniform sampler2D uNoise, uMirror; uniform mat4 uMirrorView; uniform vec4 uRings[${RINGS}];
      in vec3 vP; out vec4 color;
      void main() {
        vec3 view = vP - uEye; float d = length(view); view /= d;
        vec2 p = vP.xy;
        // Calm water: two slow swells, the ripples from the spring, and whatever touches it.
        vec2 slope = (texture(uNoise, p * 0.11 + uTime * vec2(0.010, 0.006)).xy + texture(uNoise, p * 0.23 - uTime * vec2(0.013, -0.009)).xy - 1.004) * 0.050;
        slope += (texture(uNoise, p * 0.9 + uTime * vec2(0.03, -0.045)).xy - 0.502) * 0.018;
        vec2 s = p - vec2(${FALL.x.toFixed(2)}, ${FALL.y.toFixed(2)});
        float r = length(s) + 0.02;
        slope += s / r * sin(r * 15.0 - uRun * 7.5 + texture(uNoise, p * 0.3).b * 3.0) * 0.080 * exp(-r * 0.62) * smoothstep(0.0, 0.25, r);
        for (int i = 0; i < ${RINGS}; i++) {
          vec4 k = uRings[i];
          float age = uTime - k.z;
          if (age > 5.0) continue;
          vec2 e = p - k.xy;
          float q = length(e) + 0.01, front = q - age * 0.75;
          slope += e / q * sin(front * 24.0) * exp(-front * front * 16.0) * k.w * exp(-age * 0.9);
        }
        float cold = chill(vP), ice = smoothstep(0.02, 0.45, cold);
        slope *= 1.0 - ice;
        vec3 n = normalize(vec3(-slope / (1.0 + d * 0.10), 1.0));
        float facing = max(dot(-view, n), 0.0), f = 0.03 + 0.97 * pow(1.0 - facing, 4.0);
        vec2 right = normalize(vec2(view.y, -view.x)), ahead = vec2(-right.y, right.x);
        vec4 at = uMirrorView * vec4(vP, 1.0); // the reflection may be a moment old: look it up where it was seen, and it stands still in the water
        vec2 uv = at.xy / at.w * 0.5 + 0.5;
        uv.y = 1.0 - uv.y;
        uv += vec2(dot(n.xy, right), dot(n.xy, ahead) * -1.6) * vec2(0.55, 0.9) * clamp(1.6 / d, 0.25, 0.8);
        vec3 seen = texture(uMirror, clamp(uv, 0.003, 0.997)).rgb;
        vec3 ray = reflect(view, n);
        vec3 glint = vec3(1.0, 0.86, 0.6) * sunPatch(vP) * pow(max(dot(ray, TO_SUN), 0.0), 220.0) * 5.0;
        vec3 l = uSpark.xyz - vP; float ld = length(l);
        glint += vec3(1.0, 0.62, 0.25) * uSpark.w * pow(max(dot(ray, l / ld), 0.0), 60.0) * 0.9 / (1.0 + ld * ld);
        float foam = smoothstep(0.62, 0.05, r) * smoothstep(0.42, 0.80, texture(uNoise, s * 1.9 + s / r * -uRun * 0.16).a * 0.6 + texture(uNoise, p * 3.1 + uTime * 0.08).b * 0.5);
        vec3 c = seen * f * 1.15 + glint + foam * (vec3(0.10, 0.12, 0.10) * uSky + vec3(0.42, 0.36, 0.25) * uWarm * uSunlight);
        float veil = (1.0 - f) * (1.0 - foam * 0.6);
        if (uCold.x > 0.0) { // asked of a uniform: a question that differs from dot to dot would be worked out everywhere, even in summer
          // Young ice: dark and clear in places, milky in others, with white cracks and a dusting of frost.
          vec2 bent = p + (texture(uNoise, p * 0.35).xy - 0.5) * 0.9;
          float milk = texture(uNoise, p * 0.16 + 0.3).b * 0.65 + texture(uNoise, p * 0.71).b * 0.35, dust = smoothstep(0.40, 0.78, texture(uNoise, p * 0.33 + 0.7).b * 0.7 + texture(uNoise, p * 2.7).a * 0.3 + cold * 0.12);
          float crack = 1.0 - smoothstep(0.0, 0.030, abs(texture(uNoise, bent * 0.21).b - 0.46)); crack = max(crack, (1.0 - smoothstep(0.0, 0.022, abs(texture(uNoise, bent * 0.47 + 0.4).b - 0.50))) * 0.6);
          vec3 body = mix(vec3(0.045, 0.115, 0.150), vec3(0.26, 0.38, 0.47), smoothstep(0.30, 0.75, milk)) * uSky;
          body = mix(body, RIME * 0.85 * uSky, clamp(crack * 0.75 + dust * 0.8, 0.0, 1.0));
          c = mix(c, body * 0.62 + seen * (0.10 + 0.55 * f) * (1.0 - dust * 0.8) + glint * 0.4, ice); veil *= 1.0 - ice * 0.94;
        }
        // What lies below shows through, and was already dimmed by the water above it.
        float ct = clearness(vP, d);
        color = vec4(c * ct + airLight(view) * (1.0 - ct) * max(f, ice), veil);
      }`,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
  }));
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;
  return { mesh, touch: (x, y, strength) => rings[next++ % RINGS].set(x, y, air.uTime.value, strength) };
}

/** The source itself: thin water slipping out between the roots. */
export function createSpring(noise) {
  const group = new THREE.Group();
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...air, uNoise: { value: noise } },
    vertexShader: /* glsl */ `
      ${AIR}
      out vec2 vUv; out vec4 vAir; out vec3 vWorld;
      void main() {
        vUv = uv; vWorld = position;
        vec3 v = position - uEye; float d = length(v), t = clearness(position, d);
        vAir = vec4(airLight(v / d) * (1.0 - t), t);
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      uniform sampler2D uNoise;
      in vec2 vUv; in vec4 vAir; in vec3 vWorld;
      out vec4 color;
      void main() {
        float across = vWorld.x * 0.9, run = vUv.y * vUv.y;
        float a = texture(uNoise, vec2(across * 1.3, run * 0.16 - uRun * 0.42)).b, b = texture(uNoise, vec2(across * 2.1 + 0.3, run * 0.30 - uRun * 0.66)).a;
        float rim = abs(vUv.x * 2.0 - 1.0) + (texture(uNoise, vec2(0.2 + across * 0.2, run * 0.4 - uRun * 0.21)).b - 0.5) * 0.7;
        float strand = smoothstep(0.30, 0.95, a * 0.66 + b * 0.5), body = 1.0 - smoothstep(0.35, 1.0, rim);
        float alpha = body * (0.12 + 0.80 * strand) * smoothstep(0.02, 0.45, vUv.y);
        vec3 c = vec3(0.13, 0.155, 0.13) * uSky * (0.35 + strand) + vec3(0.80, 0.68, 0.46) * uWarm * uSunlight * strand * strand * 0.75;
        float cold = chill(vWorld); c = mix(c, vec3(0.34, 0.52, 0.68) * uSky * (0.3 + 0.9 * strand), cold); alpha = mix(alpha, body * smoothstep(0.02, 0.45, vUv.y) * (0.7 + 0.3 * strand), cold);
        color = vec4((c * vAir.a + vAir.rgb) * alpha, alpha);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const strand = (points, w0, w1) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), n = 36, pos = [], uv = [], index = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = curve.getPoint(t), w = w0 + (w1 - w0) * t;
      for (let j = 0; j <= 4; j++) { const u = j / 4 - 0.5; pos.push(p.x + u * w, p.y - (0.25 - u * u) * 0.12, p.z); uv.push(j / 4, t); }
      if (i < n) for (let j = 0; j < 4; j++) { const a = i * 5 + j; index.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, material);
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  const { x, y } = FALL;
  strand([[x + 0.03, y + 0.40, 0.66], [x + 0.01, y + 0.24, 0.62], [x, y + 0.10, 0.42], [x, y + 0.03, 0.18], [x, y, -0.03]], 0.26, 0.36);
  strand([[x + 0.13, y + 0.34, 0.60], [x + 0.15, y + 0.16, 0.52], [x + 0.17, y + 0.02, 0.28], [x + 0.18, y - 0.03, -0.03]], 0.07, 0.11);
  return group;
}
