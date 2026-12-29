import * as THREE from 'three';

// Renders in linear HDR, then develops the picture like a film: many slightly shifted smaller frames melt into one sharp one,
// a lens keeps only its subject sharp, bright things glow, and a film curve (AgX, as in Blender) sets the colours.
const quad = new THREE.BufferGeometry();
quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const VERTEX = 'out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const HEAD = 'in vec2 vUv; out vec4 color; uniform sampler2D uMap; uniform vec2 uPixel;\n';
const pass = (body, uniforms = {}) => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: HEAD + body,
  uniforms: { uMap: { value: null }, uPixel: { value: new THREE.Vector2() }, ...uniforms }, depthTest: false, depthWrite: false,
});
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const STEPS = 16;
const JITTER = Array.from({ length: STEPS }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);

const FINE = [[192, 288], [352, 448], [640, 432]]; // windows for things with a fine outline, drawn at twice the size and laid over at half of it: smooth edges for little money. The smallest that fits is used
export class Finish {
  constructor(renderer) {
    this.renderer = renderer;
    const packed = renderer.extensions.has('EXT_color_buffer_float');
    const light = packed ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, internalFormat: 'R11F_G11F_B10F' } : { type: THREE.HalfFloatType, format: THREE.RGBAFormat };
    const target = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { ...light, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o });
    const full = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, internalFormat: null };
    this.scene = target({ depthBuffer: true, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.mirror = target({ depthBuffer: true });
    this.old = target({ ...full, depthBuffer: true }); // colour, and in the fourth channel the distance
    this.now = target({ ...full, depthBuffer: true });
    this.soft = target(full);
    this.a = target();
    this.b = target();
    this.c = target();
    this.d = target();
    this.e = target();
    this.four = target({ ...full, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); // four distances for every dot of the soft light
    this.mirrorView = { value: new THREE.Matrix4() };
    this.glowView = new THREE.Matrix4();
    this.screen = { value: new THREE.Vector2(4, 4) };
    this.fullPixels = { value: 720 };
    this.crisp = new THREE.Scene(); // quick little things, drawn into the finished picture
    // Things with a fine outline that move: a small window around them is drawn with four looks per dot and laid over the picture.
    this.fine = { scene: new THREE.Scene(), box: new THREE.Vector4(), on: false, camera: new THREE.PerspectiveCamera(), crop: { value: new THREE.Vector4(0, 0, 1, 1) }, warm: true };
    this.fine.camera.matrixAutoUpdate = this.fine.camera.matrixWorldAutoUpdate = false;
    this.fine.targets = FINE.map(([w, h]) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: false }));
    this.rays = new THREE.Scene(); // soft light, drawn at an eighth of the size
    this.distance = { value: this.four.texture };
    this.camera = new THREE.Camera();
    this.mesh = new THREE.Mesh(quad);
    this.mesh.frustumCulled = false;
    this.count = 0;
    this.fresh = 0;
    this.before = new THREE.Matrix4();
    this.matrix = new THREE.Matrix4();
    this.inverse = new THREE.Matrix4();
    this.under = new THREE.PerspectiveCamera();
    this.under.matrixAutoUpdate = this.under.matrixWorldAutoUpdate = false;
    this.under.layers.set(1);
    this.lens = { focus: { value: 8 }, open: { value: 1 } };

    this.settle = pass(/* glsl */ `
      uniform sampler2D uDepth, uOld; uniform mat4 uBack; uniform vec3 uFrom; uniform vec2 uRange; uniform float uKeep; uniform vec2 uJitter;
      vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
      vec3 open(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.004); }
      // What is remembered moves with the camera, a fraction of a dot each time. Plain reading would blur it a little more with every picture; this keeps it sharp.
      vec3 sharp(vec2 uv) {
        vec2 size = vec2(textureSize(uOld, 0)), p = uv * size, c = floor(p - 0.5) + 0.5, f = p - c;
        vec2 w0 = f * (f * (1.0 - 0.5 * f) - 0.5), w1 = 1.0 + f * f * (1.5 * f - 2.5), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (0.5 * f - 0.5), w = w1 + w2;
        vec2 a = (c - 1.0) / size, b = (c + w2 / w) / size, d = (c + 2.0) / size;
        vec4 s = vec4(texture(uOld, vec2(b.x, a.y)).rgb, 1.0) * (w.x * w0.y) + vec4(texture(uOld, vec2(a.x, b.y)).rgb, 1.0) * (w0.x * w.y) + vec4(texture(uOld, b).rgb, 1.0) * (w.x * w.y)
          + vec4(texture(uOld, vec2(d.x, b.y)).rgb, 1.0) * (w3.x * w.y) + vec4(texture(uOld, vec2(b.x, d.y)).rgb, 1.0) * (w.x * w3.y);
        return s.rgb / s.a;
      }
      void main() {
        ivec2 size = textureSize(uMap, 0), last = size - 1;
        vec2 want = vUv * vec2(size) + uJitter; // where this screen pixel lies in the smaller, shifted frame
        ivec2 at = clamp(ivec2(floor(want)), ivec2(0), last);
        vec2 off = want - vec2(at) - 0.5;
        vec3 c = squash(texelFetch(uMap, at, 0).rgb), lo = c, hi = c, mean = c, sq = c * c, near = c * exp(-2.2 * dot(off, off)); float n = exp(-2.2 * dot(off, off)), hit = n;
        for (int i = 0; i < 4; i++) {
          ivec2 o = ivec2(i < 2 ? i * 2 - 1 : 0, i < 2 ? 0 : i * 2 - 5);
          vec3 t = squash(texelFetch(uMap, clamp(at + o, ivec2(0), last), 0).rgb); mean += t; sq += t * t; lo = min(lo, t); hi = max(hi, t);
          vec2 e = off - vec2(o); float w = exp(-2.2 * dot(e, e)); near += t * w; n += w;
        }
        c = near / n;
        ivec2 q = clamp(at + ivec2(sign(off)), ivec2(0), last); float z = min(texelFetch(uDepth, at, 0).r, texelFetch(uDepth, q, 0).r); // whatever is in front decides how this spot moved
        mean *= 0.2; vec3 dev = sqrt(max(sq * 0.2 - mean * mean, 0.0)) * 1.7;
        lo = max(lo, mean - dev); hi = min(hi, mean + dev);
        vec3 s = vec3(vUv, z) * 2.0 - 1.0; vec4 p = uBack * vec4(s, 1.0); vec2 uv = p.xy / p.w * 0.5 + 0.5;
        float keep = uKeep * step(0.0, min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)));
        vec2 go = abs(uv - vUv) * vec2(textureSize(uOld, 0)); float far = max(go.x, go.y);
        vec3 old = squash(max(far > 0.02 && far < 6.0 ? sharp(uv) : texture(uOld, uv).rgb, 0.0)); // standing still nothing blurs, and in quick flight nobody could see it
        vec3 mid = (lo + hi) * 0.5, half_ = (hi - lo) * 0.5 + 0.002, v = old - mid, a = abs(v / half_);
        float m = max(a.x, max(a.y, a.z));
        old = m > 1.0 ? mid + v / m : old;
        float moved = smoothstep(3.0, 9.0, m); // something moved here: what is remembered no longer fits, so take a soft fresh look
        if (moved > 0.0) { c = mix(c, squash(texture(uMap, want / vec2(size)).rgb), moved); keep *= 1.0 - 0.65 * moved; }
        color = vec4(open(mix(c, old, keep * (1.0 - 0.16 * hit))), length(vec3(s.xy * uFrom.xy, 1.0)) * uRange.x / (uRange.y - s.z));
      }`, { uDepth: { value: this.scene.depthTexture }, uOld: { value: null }, uBack: { value: new THREE.Matrix4() }, uFrom: { value: new THREE.Vector3() }, uRange: { value: new THREE.Vector2() }, uKeep: { value: 0 }, uJitter: { value: new THREE.Vector2() } });
    this.crispUniforms = { uDepth: { value: this.scene.depthTexture }, uFull: { value: new THREE.Vector2(4, 4) }, uRange: this.settle.uniforms.uRange, uCrop: this.fine.crop };
    // Out-of-focus light spreads into discs, as in a real lens. Sharp things never bleed into them.
    const LENS = 'uniform float uFocus, uOpen; float blur(float d) { return clamp((d < uFocus ? 1.35 : 1.0) * abs(1.0 / max(d, 0.2) - 1.0 / uFocus) * uFocus * uOpen - 0.14, 0.0, 1.0); }\n';
    const lens = { uFocus: this.lens.focus, uOpen: this.lens.open };
    this.defocus = pass(LENS + /* glsl */ `
      void main() {
        vec4 c = texture(uMap, vUv); float r = blur(c.a);
        vec3 sum = c.rgb; float n = 1.0;
        for (int i = 1; i < 10; i++) {
          float f = sqrt(float(i) / 9.0), a = float(i) * 2.39996; vec2 o = vec2(cos(a), sin(a)) * f;
          vec4 s = texture(uMap, vUv + o * uPixel * 7.0 * max(r, 0.35)); float k = blur(s.a), w = smoothstep(f - 0.35, f, k * 1.25);
          w = s.a > c.a ? min(w, r * 1.6) : w;
          s.rgb = min(s.rgb, vec3(9.0)); sum += s.rgb * w; n += w; r = max(r, s.a < c.a ? k * w * 0.8 : 0.0);
        }
        color = vec4(sum / n, r);
      }`, lens);
    this.bright = pass(`void main() {
      vec3 c = vec3(0.0);
      for (int i = 0; i < 4; i++) { vec2 o = vec2(i & 1, i >> 1) * 2.0 - 1.0; vec3 s = min(texture(uMap, vUv + o * uPixel).rgb, vec3(7.0)); c += s * smoothstep(0.30, 1.2, max(s.r, s.g)); }
      color = vec4(c * 0.25, 1.0);
    }`);
    this.blur = pass(`void main() {
      vec3 c = texture(uMap, vUv).rgb * 0.227;
      c += (texture(uMap, vUv + uPixel * 1.38).rgb + texture(uMap, vUv - uPixel * 1.38).rgb) * 0.316;
      c += (texture(uMap, vUv + uPixel * 3.23).rgb + texture(uMap, vUv - uPixel * 3.23).rgb) * 0.0703;
      color = vec4(c, 1.0);
    }`);
    this.peek = pass('void main() { vec2 e = 2.0 / vec2(textureSize(uMap, 0)); color = vec4(texture(uMap, vUv + e).a, texture(uMap, vUv - e).a, texture(uMap, vUv + vec2(e.x, -e.y)).a, texture(uMap, vUv + vec2(-e.x, e.y)).a); }');
    this.calm = pass('uniform sampler2D uOld; uniform mat4 uBack; uniform float uDeep, uKeep; void main() { vec4 p = uBack * vec4(vUv * 2.0 - 1.0, uDeep, 1.0); color = mix(texture(uMap, vUv), texture(uOld, p.xy / p.w * 0.5 + 0.5), uKeep); }', { uOld: { value: null }, uBack: { value: new THREE.Matrix4() }, uDeep: { value: 0 }, uKeep: { value: 0 } });
    this.copy = pass('void main() { color = texture(uMap, vUv); }');
    this.inlay = pass('uniform vec2 uPart, uShift; void main() { vec2 at = vUv - uShift; color = at.x < 0.0 || at.y < 0.0 ? vec4(0.0) : texture(uMap, at * uPart); }', { uPart: { value: new THREE.Vector2(1, 1) }, uShift: { value: new THREE.Vector2() } });
    Object.assign(this.inlay, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.lay = pass('void main() { color = vec4((texture(uMap, vUv + uPixel * 0.5).rgb + texture(uMap, vUv - uPixel * 0.5).rgb + texture(uMap, vUv + uPixel * vec2(0.5, -0.5)).rgb + texture(uMap, vUv + uPixel * vec2(-0.5, 0.5)).rgb) * 0.25, 1.0); }');
    Object.assign(this.lay, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.develop = pass(/* glsl */ `uniform sampler2D uGlow, uSoft; uniform mat4 uGlowBack; uniform float uDeep;
    vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
    vec3 open(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.004); }
    uniform float uTime, uExposure, uFade, uShutter, uSharp, uCrisp; uniform mat4 uBack; uniform vec3 uFrom; uniform vec2 uRange;
    vec3 agx(vec3 c) {
      c = mat3(0.842479, 0.0423283, 0.0423757, 0.0784336, 0.878469, 0.0784336, 0.0792237, 0.0791661, 0.879143) * c;
      c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
      vec3 x2 = c * c, x4 = x2 * x2;
      c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
      c = pow(max(c, 0.0), vec3(1.42)) * 1.07; // high contrast
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = l + (c - l) * 1.28;
      return mat3(1.19688, -0.0528968, -0.0529716, -0.0980209, 1.1519, -0.0980434, -0.0990297, -0.0989612, 1.15107) * c;
    }
    void main() {
      vec4 sharp = texture(uMap, vUv), soft = texture(uSoft, vUv);
      // Sharpened as far as each spot can bear: fine detail comes forward, hard edges get no halo.
      vec3 e = squash(sharp.rgb), up = squash(texture(uMap, vUv + vec2(0.0, uPixel.y)).rgb), down = squash(texture(uMap, vUv - vec2(0.0, uPixel.y)).rgb), left = squash(texture(uMap, vUv - vec2(uPixel.x, 0.0)).rgb), right = squash(texture(uMap, vUv + vec2(uPixel.x, 0.0)).rgb);
      vec3 low = min(e, min(min(up, down), min(left, right))), high = max(e, max(max(up, down), max(left, right)));
      vec3 bear = sqrt(clamp(min(low, 1.0 - high) / max(high, 1e-4), 0.0, 1.0)) * -uSharp;
      vec3 c = (e + (up + down + left + right) * bear) / (1.0 + 4.0 * bear), room = (high - low) * 0.22;
      c = open(clamp(clamp(c + (e - (up + down + left + right) * 0.25) * uCrisp, low - room, high + room), 0.0, 0.995)); // the browser enlarges the picture and softens it a little: give that back beforehand
      c = mix(c, soft.rgb, smoothstep(0.04, 0.30, soft.a));
      float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
      if (uShutter > 0.0) { // an open shutter: what rushes past is drawn out along its way, or a quick flight would look like a row of stills
        vec2 s = vUv * 2.0 - 1.0; float z = sharp.a / length(vec3(s * uFrom.xy, 1.0));
        vec4 p = uBack * vec4(s, uRange.y - uRange.x / max(z, 0.2), 1.0);
        vec2 way = (vUv - (p.xy / p.w * 0.5 + 0.5)) * uShutter; float dots = length(way / uPixel), fast = smoothstep(2.0, 7.0, dots);
        if (fast > 0.0) {
          way *= min(1.0, 46.0 / dots);
          vec3 t = vec3(0.0);
          for (int i = 0; i < 6; i++) t += texture(uSoft, vUv + way * ((float(i) + n) / 6.0 - 0.5)).rgb;
          c = mix(c, t / 6.0, fast);
        }
      }
      vec4 g = uGlowBack * vec4(vUv * 2.0 - 1.0, uDeep, 1.0); // the glow may be one picture old: read it where it was then
      c += texture(uGlow, g.xy / g.w * 0.5 + 0.5).rgb * 0.34;
      vec2 q = vUv - 0.5;
      c = agx(c * uExposure * uFade * (1.0 - dot(q, q) * 1.05));
      color = vec4(c + (n - 0.5) * 0.017, 1.0);
    }`, { uSharp: { value: 0.19 }, uCrisp: { value: 0 }, uShutter: { value: 0 }, uBack: this.settle.uniforms.uBack, uFrom: this.settle.uniforms.uFrom, uRange: this.settle.uniforms.uRange, uGlowBack: { value: new THREE.Matrix4() }, uDeep: { value: 0 }, uGlow: { value: null }, uSoft: { value: null }, uTime: { value: 0 }, uExposure: { value: 2.1 }, uFade: { value: 1 } });
  }

  /** `w`, `h`: the finished picture. `share`: how much of it is drawn anew each time; the rest is remembered. */
  resize(w, h, share) {
    const sw = Math.max(2, Math.round(w * share)), sh = Math.max(2, Math.round(h * share));
    this.scene.setSize(sw, sh);
    this.mirror.setSize(Math.round(sw * 0.45), Math.round(sh * 0.45));
    this.screen.value.set(sw, sh);
    this.renew = true; // the emptied pictures must all be drawn again at once, or something would blink
    // The finishing touches cost as much as the forest. When frames are dear they work on a slightly smaller picture, and the last step enlarges it.
    const k = this.polish ?? Math.min(1, Math.max(share < 0.4 ? 0.72 : 0.78, 0.8 + 0.05 * Math.floor((share - 0.499) / 0.05)));
    w = Math.round(w * k); h = Math.round(h * k);
    this.develop.uniforms.uCrisp.value = k < 0.98 ? 0.45 : 0;
    if (this.w === w && this.h === h) return; // only the share changed: what is remembered stays valid
    const same = this.fresh && Math.abs(this.w / this.h - w / h) < 0.02;
    this.w = w;
    this.h = h;
    this.crispUniforms.uFull.value.set(w, h);
    this.fullPixels.value = h;
    this.old.setSize(w, h);
    if (same) { // carry over what is remembered: the change of size goes unnoticed
      this.run(this.copy, this.now, this.old, 0, 0);
      [this.old, this.now] = [this.now, this.old];
      this.old.setSize(w, h);
    } else { this.now.setSize(w, h); this.fresh = 0; }
    this.soft.setSize(w >> 1, h >> 1);
    this.a.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    this.b.setSize(this.a.width, this.a.height);
    this.c.setSize(Math.max(1, w >> 3), Math.max(1, h >> 3));
    this.d.setSize(this.c.width, this.c.height);
    this.e.setSize(this.c.width, this.c.height);
    this.four.setSize(this.c.width, this.c.height);
  }

  /** Forgets everything drawn so far. */
  again() { this.fresh = this.count = 0; this.fine.warm = true; this.fine.last = null; }

  run(material, input, output, px, py) {
    material.uniforms.uMap.value = input.texture;
    material.uniforms.uPixel.value.set(px, py);
    this.mesh.material = material;
    this.renderer.setRenderTarget(output);
    this.renderer.render(this.mesh, this.camera);
  }

  /** The forest seen from below the surface, which is what still water shows. */
  reflect(world, camera, eye) {
    const { under, renderer } = this, z = eye.value.z;
    under.matrixWorld.copy(camera.matrixWorld).premultiply(FLIP).multiply(TURN);
    under.matrixWorldInverse.copy(under.matrixWorld).invert();
    under.projectionMatrix.copy(camera.projectionMatrix);
    under.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    eye.value.z = -z;
    this.mirrorView.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    renderer.setRenderTarget(this.mirror);
    renderer.clear();
    renderer.render(world, under);
    eye.value.z = z;
  }

  /** `fine.box`: the part of the picture (-1..1) the birds are in. */
  drawFine(camera, now, again) {
    const last = this.fine.last;
    if (again && last && last.w === this.w) { // a bird that only stands there is not drawn anew each time, just moved along with the picture
      const x = last.x + (this.fine.box.x - last.box.x) * 0.5 * this.w, y = last.y + (this.fine.box.y - last.box.y) * 0.5 * this.h, ix = Math.floor(x), iy = Math.floor(y);
      return this.layFine(now, last, ix, iy, (x - ix) / last.bw, (y - iy) / last.bh);
    }
    const { fine, renderer, w, h } = this, b = fine.box, x0 = Math.max(0, Math.floor((b.x * 0.5 + 0.5) * w)), y0 = Math.max(0, Math.floor((b.y * 0.5 + 0.5) * h)), x1 = Math.min(w, Math.ceil((b.z * 0.5 + 0.5) * w)), y1 = Math.min(h, Math.ceil((b.w * 0.5 + 0.5) * h));
    if (fine.warm) fine.warm = false; else if (x1 - x0 < 2 || y1 - y0 < 2) return;
    const bw = Math.max(2, x1 - x0), bh = Math.max(2, y1 - y0), fits = FINE.findIndex(([x, y]) => 2 * bw <= x && 2 * bh <= y), size = fits < 0 ? FINE.length - 1 : fits, k = Math.min(2, FINE[size][0] / bw, FINE[size][1] / bh), tw = Math.max(2, Math.round(bw * k)), th = Math.max(2, Math.round(bh * k)), c = fine.camera, t = fine.targets[size];
    c.matrixWorld.copy(camera.matrixWorld); c.matrixWorldInverse.copy(camera.matrixWorldInverse);
    CROP.set(w / bw, 0, 0, (w - 2 * x0 - bw) / bw, 0, h / bh, 0, (h - 2 * y0 - bh) / bh, 0, 0, 1, 0, 0, 0, 0, 1);
    c.projectionMatrix.multiplyMatrices(CROP, camera.projectionMatrix); c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    fine.crop.value.set(x0 / w, y0 / h, bw / w / tw, bh / h / th);
    t.viewport.set(0, 0, tw, th); t.scissor.set(0, 0, tw, th); t.scissorTest = true;
    renderer.setRenderTarget(t);
    renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.setClearColor(0x000000, 1);
    renderer.render(fine.scene, c);
    fine.last = { box: b.clone(), x: x0, y: y0, bw, bh, tw, th, size, w };
    this.layFine(now, fine.last, x0, y0, 0, 0);
  }

  layFine(now, { bw, bh, tw, th, size }, x, y, dx, dy) {
    now.viewport.set(x, y, bw, bh);
    this.inlay.uniforms.uPart.value.set(tw / FINE[size][0], th / FINE[size][1]);
    this.inlay.uniforms.uShift.value.set(dx, dy);
    this.run(this.inlay, this.fine.targets[size], now, 0, 0);
    now.viewport.set(0, 0, this.w, this.h);
  }

  /** `ice`: the water is frozen, and what it shows hardly changes. */
  render(world, camera, time, eye, water, still, shutter, ice) {
    const { renderer, scene, a, b, settle, w, h } = this;
    // Every picture has to be ready in time, so slow things take turns: one draws the reflection, the next one glow and sunbeams, the third the bird.
    const all = !this.fresh || this.renew, turn = this.count % 3, mirror = all || (turn === 0 && (!ice || this.count % 6 === 0)), glow = all || turn === 1 || (!water && turn === 2);
    this.renew = false;
    if (water && mirror) this.reflect(world, camera, eye);
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const inverse = this.inverse.copy(this.matrix).invert(), deep = -camera.projectionMatrix.elements[10] + camera.projectionMatrix.elements[14] / this.lens.focus.value;
    settle.uniforms.uBack.value.copy(inverse).premultiply(this.before); // from this picture straight to the one before
    const [jx, jy] = JITTER[this.count++ % STEPS], e = camera.projectionMatrix.elements, e8 = e[8], e9 = e[9];
    e[8] += (jx * 2) / scene.width;
    e[9] += (jy * 2) / scene.height;
    renderer.setRenderTarget(scene);
    renderer.clear();
    renderer.render(world, camera);
    e[8] = e8;
    e[9] = e9;
    [this.old, this.now] = [this.now, this.old];
    settle.uniforms.uOld.value = this.old.texture;
    settle.uniforms.uKeep.value = this.fresh ? 0.96 : 0;
    settle.uniforms.uFrom.value.set(1 / e[0], 1 / e[5], 0);
    settle.uniforms.uRange.value.set(-e[14], -e[10]);
    settle.uniforms.uJitter.value.set(-jx, -jy);
    this.run(settle, scene, this.now, 1 / w, 1 / h);
    this.before.copy(this.matrix);
    this.fresh = 1;
    const now = this.now;
    renderer.setRenderTarget(now);
    renderer.clearDepth();
    renderer.render(this.crisp, camera);
    if (this.fine.on || this.fine.warm) this.drawFine(camera, now, this.fine.calm && (still ? turn !== 2 : turn === 0));
    this.run(this.defocus, now, this.soft, 1 / w, 1 / h);
    if (glow) {
      this.run(this.bright, this.soft, a, 1 / w, 1 / h); // the half-size picture is enough for a glow
      this.run(this.blur, a, b, 1.6 / a.width, 0);
      this.run(this.blur, b, a, 0, 1.6 / a.height);
      this.run(this.blur, a, b, 3.4 / a.width, 0);
      this.run(this.blur, b, a, 0, 3.4 / a.height);
      this.run(this.peek, now, this.four, 0, 0);
      renderer.setRenderTarget(this.c);
      renderer.clear();
      renderer.render(this.rays, camera);
      // Beams and halos are calmed over a few pictures, seen from where the camera is now.
      const m = this.calm.uniforms;
      m.uOld.value = this.d.texture;
      m.uKeep.value = all ? 0 : 0.62;
      m.uDeep.value = deep;
      m.uBack.value.copy(inverse).premultiply(this.glowView);
      this.run(this.calm, this.c, this.e, 0, 0);
      [this.d, this.e] = [this.e, this.d];
      this.run(this.lay, this.d, a, 1 / this.c.width, 1 / this.c.height);
      this.glowView.copy(this.matrix);
    }
    const u = this.develop.uniforms;
    u.uShutter.value = still || all ? 0 : shutter;
    u.uDeep.value = deep;
    u.uGlowBack.value.copy(inverse).premultiply(this.glowView);
    u.uGlow.value = a.texture;
    u.uSoft.value = this.soft.texture;
    u.uTime.value = time;
    this.run(this.develop, now, null, 1 / w, 1 / h);
  }
}
// Mirrored at the water line, then turned upside down so that every triangle keeps its front.
const CROP = new THREE.Matrix4();
const FLIP = new THREE.Matrix4().makeScale(1, 1, -1), TURN = new THREE.Matrix4().makeScale(1, -1, 1);
