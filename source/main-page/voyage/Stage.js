import { flake, lay, puff } from './shaders.js';

// Named one by one: with "import *" the build puts a helper into the main page's file, and Snow and Ocean would load that whole file for it.
const SHADERS = { puff, flake, lay };

const ROOT = '/voyage/', PUFFS = 30, BOX = [15, 10, 13];
const TEXTURES = { uFrost: 'frost.webp', uClouds: 'clouds.webp' };
const get = (f) => fetch(ROOT + f).then((r) => { if (!r.ok) throw new Error(f); return r; });

/** A thin sheet of glass before the worlds. While somebody travels, everything that belongs to neither world is painted on it. */
export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = (this.gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }));
    this.ready = false;
    if (!gl) return;
    canvas.addEventListener('webglcontextlost', () => { this.ready = false; });
    this.programs = {};
    for (const [name, [vertex, fragment]] of Object.entries(SHADERS)) this.programs[name] = this.program(vertex, fragment);
    this.none = gl.createVertexArray();
    this.seeds = Array.from({ length: PUFFS }, (_, i) => { const r = (k) => { const x = Math.sin((i + 1) * k) * 43758.5453; return x - Math.floor(x); }; return [r(12.98), r(78.23), r(37.71), r(93.98), r(51.3), r(27.1)]; });
    this.list = this.seeds.map((s) => ({ s, x: 0, y: 0, z: 0, a: 0 }));
    this.puffs = new Float32Array(PUFFS * 8);
    this.puffArray = this.array(this.puffs, gl.DYNAMIC_DRAW, [[0, 4, 0], [1, 4, 16]], 32, 1);
  }

  program(vertex, fragment) {
    const { gl } = this, p = gl.createProgram(), shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([kind, source]) => { const s = gl.createShader(kind); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s); return s; });
    gl.linkProgram(p);
    return { p, shaders, at: {} };
  }

  array(data, usage, attributes, stride, divisor = 0) {
    const { gl } = this, vao = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    for (const [i, size, offset, type = gl.FLOAT, normal = false] of attributes) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, type, normal, stride, offset); if (divisor) gl.vertexAttribDivisor(i, divisor); }
    gl.bindVertexArray(null);
    return { vao, buffer };
  }

  async load() {
    const { gl } = this;
    if (!gl) return;
    const pictures = await Promise.all(Object.entries(TEXTURES).map(async ([name, file]) => [name, await createImageBitmap(await (await get(file)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })]));
    this.textures = {};
    for (const [name, image] of pictures) {
      const t = (this.textures[name] = gl.createTexture());
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const wrap = name === 'uClouds' ? gl.CLAMP_TO_EDGE : gl.REPEAT;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      image.close();
    }
    for (const [name, { p, shaders }] of Object.entries(this.programs)) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`[voyage] ${name}: ${shaders.map((s) => gl.getShaderInfoLog(s)).join(' ')} ${gl.getProgramInfoLog(p)}`);
    this.resize();
    this.ready = true;
  }

  target(w, h) {
    const { gl } = this, texture = gl.createTexture(), frame = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, frame, w, h };
  }

  resize() {
    const { gl } = this, w = innerWidth, h = innerHeight;
    if (!gl || !w || !h || (this.w === w && this.h === h)) return;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    if (this.soft) { gl.deleteTexture(this.soft.texture); gl.deleteFramebuffer(this.soft.frame); }
    this.soft = this.target(w >> 1, h >> 1);
  }

  use(name, values = {}) {
    const { gl } = this, { p, at } = this.programs[name], set = (k, v) => {
      const l = k in at ? at[k] : (at[k] = gl.getUniformLocation(p, k));
      if (!l) return;
      if (typeof v === 'number') gl.uniform1f(l, v); else gl[`uniform${v.length}fv`](l, v);
    };
    gl.useProgram(p);
    let unit = 0;
    for (const [k, t] of Object.entries({ ...this.textures, uSoft: this.soft.texture })) {
      const l = k in at ? at[k] : (at[k] = gl.getUniformLocation(p, k));
      if (!l) continue;
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(l, unit++);
    }
    for (const k in this.view) set(k, this.view[k]);
    for (const k in values) set(k, values[k]);
  }

  into(t) { const { gl } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.frame : null); gl.viewport(0, 0, t ? t.w : this.w, t ? t.h : this.h); }

  full() { const { gl } = this; gl.bindVertexArray(this.none); gl.drawArrays(gl.TRIANGLES, 0, 3); }

  /** Lets the graphics card see everything once behind the loading screen, so nothing has to be prepared in flight. */
  warm(scenes) { if (this.ready) { for (const s of scenes) this.draw(s); this.clear(); } }

  clear() { if (!this.ready) return; const { gl } = this; this.into(null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); this.blank = true; }

  /** s: { time, frost, white, veil, flakes, moved, before, clouds: {cover, shade, light, size}, fov } */
  draw(s) {
    if (!this.ready) return;
    const { gl, w, h } = this;
    this.blank = false;
    const tan = Math.tan(((s.fov || 52) * Math.PI) / 360);
    this.view = { uLens: [(tan * w) / h, tan], uTime: s.time % 600 };
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);

    const soft = s.clouds && s.clouds.cover > 0.004;
    if (soft) {
      this.into(this.soft);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      this.blend();
      const n = this.scatter(s);
      if (n) {
        this.use('puff', { uShade: s.clouds.shade, uLight: s.clouds.light });
        gl.bindBuffer(gl.ARRAY_BUFFER, this.puffArray.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.puffs, 0, n * 8);
        gl.bindVertexArray(this.puffArray.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      }
      gl.disable(gl.BLEND);
    }
    this.into(null);
    this.use('lay', { uGrowth: s.frost || 0, uAspect: w / h, uVeil: soft || s.veil > 0 ? s.veil : -1, uWhite: s.white || [1, 1, 1] });
    if (!soft && s.veil > 0) { this.into(this.soft); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); this.into(null); }
    this.full();
    if (s.flakes > 0.004) { this.blend(); this.use('flake', { uAmount: s.flakes, uMoved: s.moved, uBefore: s.before, uPixels: [w, h], uLight: s.flakeLight || [0.96, 0.98, 1] }); gl.bindVertexArray(this.none); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 520); }
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  blend() { const { gl } = this; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }

  /** Clouds hang in a box of air that the visitor flies through; the furthest are painted first. */
  scatter(s) {
    const { cover, size = 1 } = s.clouds, tan = this.view.uLens[1], out = this.puffs, mod = (a, b) => ((a % b) + b) % b;
    for (const c of this.list) {
      const r = c.s;
      c.z = mod(r[2] * BOX[2] - s.moved[2], BOX[2]) + 0.25; c.x = mod(r[0] * BOX[0] - s.moved[0], BOX[0]) - BOX[0] / 2; c.y = mod(r[1] * BOX[1] - s.moved[1], BOX[1]) - BOX[1] / 2;
      c.r = (1.9 + 2.3 * r[3]) * size;
      const near = Math.min(1, Math.max(0, (c.z - 0.35) / 1.5)), far = 1 - Math.max(0, (c.z - BOX[2] * 0.62) / (BOX[2] * 0.38 + 0.25)), edge = Math.min(1, (BOX[0] / 2 - Math.abs(c.x)) / 1.6, (BOX[1] / 2 - Math.abs(c.y)) / 1.2);
      c.a = Math.min(1, Math.max(0, cover * 1.5 - r[4] * 0.5)) * near * near * (3 - 2 * near) * Math.max(0, far) * Math.max(0, edge);
      if (Math.abs(c.y) - c.r > c.z * tan * 1.05 || Math.abs(c.x) - c.r > c.z * this.view.uLens[0] * 1.05) c.a = 0;
    }
    this.list.sort((a, b) => b.z - a.z);
    let n = 0;
    for (const c of this.list) if (c.a > 0.004) { const o = n++ * 8; out[o] = c.x; out[o + 1] = c.y; out[o + 2] = c.z; out[o + 3] = c.r; out[o + 4] = (c.s[4] - 0.5) * 1.1 + s.time * 0.02 * (c.s[5] - 0.5); out[o + 5] = Math.floor(c.s[5] * 4); out[o + 6] = c.a; out[o + 7] = (c.z / BOX[2]) * 0.12; }
    return n;
  }
}
