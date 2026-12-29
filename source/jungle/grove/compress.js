import * as THREE from 'three';

// Big pictures are squeezed on the graphics card itself while loading (S3TC blocks): an eighth of the memory,
// and much quicker to look up than plain pixels. Files stay small because they travel as WebP.
const VERTEX = '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }';
const FRAGMENT = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uMap; uniform int uLevel; uniform bool uAlpha;
layout(location = 0) out uvec4 block;
uint pack565(vec3 c) { uvec3 q = uvec3(round(c * vec3(31.0, 63.0, 31.0))); return (q.r << 11) | (q.g << 5) | q.b; }
vec3 unpack565(uint c) { return vec3(c >> 11, (c >> 5) & 63u, c & 31u) / vec3(31.0, 63.0, 31.0); }
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) * 4, last = textureSize(uMap, uLevel) - 1;
  vec4 t[16]; vec3 mean = vec3(0.0); vec2 range = vec2(1.0, 0.0);
  for (int i = 0; i < 16; i++) { t[i] = texelFetch(uMap, min(at + ivec2(i & 3, i >> 2), last), uLevel); mean += t[i].rgb; range = vec2(min(range.x, t[i].a), max(range.y, t[i].a)); }
  mean /= 16.0;
  vec3 xx = vec3(0.0), xy = vec3(0.0);
  for (int i = 0; i < 16; i++) { vec3 d = t[i].rgb - mean; xx += d * d; xy += d * d.gbr; }
  vec3 axis = vec3(1.0, 1.2, 0.8);
  for (int i = 0; i < 4; i++) { axis = vec3(dot(axis, vec3(xx.r, xy.r, xy.b)), dot(axis, vec3(xy.r, xx.g, xy.g)), dot(axis, vec3(xy.b, xy.g, xx.b))); axis /= max(max(abs(axis.r), max(abs(axis.g), abs(axis.b))), 1e-7); }
  float len = dot(axis, axis);
  if (len < 1e-6) { axis = vec3(1.0); len = 3.0; }
  float lo = 1e9, hi = -1e9;
  for (int i = 0; i < 16; i++) { float s = dot(t[i].rgb - mean, axis) / len; lo = min(lo, s); hi = max(hi, s); }
  float inset = (hi - lo) / 20.0;
  uint a = pack565(clamp(mean + axis * (hi - inset), 0.0, 1.0)), b = pack565(clamp(mean + axis * (lo + inset), 0.0, 1.0));
  if (a < b) { uint s = a; a = b; b = s; }
  uint bits = 0u;
  if (a != b) {
    vec3 A = unpack565(a), B = unpack565(b), d = A - B; float n = dot(d, d);
    for (int i = 15; i >= 0; i--) { float s = clamp(dot(t[i].rgb - B, d) / n, 0.0, 1.0) * 3.0; uint k = uint(round(s)); bits = (bits << 2) | (k == 3u ? 0u : k == 2u ? 2u : k == 1u ? 3u : 1u); }
  }
  uvec2 colour = uvec2(a | (b << 16), bits);
  if (!uAlpha) { block = uvec4(colour, 0u, 0u); return; }
  uint a0 = uint(round(range.y * 255.0)), a1 = uint(round(range.x * 255.0)), low = 0u, high = 0u;
  if (a0 > a1) for (int i = 0; i < 16; i++) {
    uint k = uint(round((float(t[i].a) - range.x) / (range.y - range.x) * 7.0)), code = k == 7u ? 0u : k == 0u ? 1u : 8u - k;
    int bit = i * 3;
    if (bit < 32) low |= code << bit;
    if (bit > 29) high |= bit < 32 ? code >> (32 - bit) : code << (bit - 32);
  }
  block = uvec4(a0 | (a1 << 8) | (low << 16), (low >> 16) | (high << 16), colour);
}`;

let program = null;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
/** The squeezer is built in the background; asked for early, it is there when the first picture arrives. */
export function squeezer(renderer) {
  if (program) return program;
  const gl = renderer.getContext(), quiet = gl.getExtension('KHR_parallel_shader_compile'), p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s); }
  gl.linkProgram(p);
  return (program = (async () => {
    while (quiet && !gl.getProgramParameter(p, quiet.COMPLETION_STATUS_KHR)) await pause(10);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error('[jungle]', gl.getProgramInfoLog(p));
    return p;
  })());
}

/** Returns a ready texture. `alpha` keeps the fourth channel (one byte per pixel instead of half). The page does not wait for the graphics card meanwhile. */
export async function squeeze(renderer, image, { alpha = false, anisotropy = 2 } = {}) {
  const gl = renderer.getContext(), ext = renderer.extensions.get('WEBGL_compressed_texture_s3tc');
  const w = image.width, h = image.height;
  const finish = (t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = anisotropy; t.flipY = false; t.needsUpdate = true; return t; };
  if (!ext || w % 4 || h % 4) { const t = new THREE.Texture(image); t.generateMipmaps = true; return finish(t); }
  const program = await squeezer(renderer);
  const plain = gl.createTexture(), levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, plain);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const out = gl.createTexture(), frame = gl.createFramebuffer(), empty = gl.createVertexArray();
  gl.bindTexture(gl.TEXTURE_2D, out);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, w / 4, h / 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
  gl.bindTexture(gl.TEXTURE_2D, plain);
  gl.useProgram(program);
  gl.bindVertexArray(empty);
  for (const s of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST]) gl.disable(s);
  gl.colorMask(true, true, true, true);
  gl.uniform1i(gl.getUniformLocation(program, 'uMap'), 0);
  gl.uniform1i(gl.getUniformLocation(program, 'uAlpha'), alpha ? 1 : 0);
  // All sizes are written one after the other into one buffer on the card, which is fetched when it is done.
  const sizes = Array.from({ length: levels }, (_, l) => { const lw = Math.max(1, w >> l), lh = Math.max(1, h >> l); return { lw, lh, bw: Math.max(1, Math.ceil(lw / 4)), bh: Math.max(1, Math.ceil(lh / 4)) }; });
  const all = sizes.reduce((n, { bw, bh }) => n + bw * bh * 4, 0), buffer = gl.createBuffer(), at = gl.getUniformLocation(program, 'uLevel');
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, all * 4, gl.STREAM_READ);
  sizes.reduce((offset, { bw, bh }, l) => {
    gl.viewport(0, 0, bw, bh);
    gl.uniform1i(at, l);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, bw, bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, offset);
    return offset + bw * bh * 16;
  }, 0);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(frame);
  gl.deleteVertexArray(empty);
  gl.deleteTexture(plain);
  gl.deleteTexture(out);
  renderer.resetState();
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  while (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost()) await pause(8);
  gl.deleteSync(fence);
  const blocks = new Uint32Array(all), mipmaps = [];
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, blocks);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.deleteBuffer(buffer);
  let from = 0;
  for (const { lw, lh, bw, bh } of sizes) {
    const n = bw * bh * 4;
    let data = blocks.subarray(from, from + n);
    if (!alpha) { data = new Uint32Array(n / 2); for (let i = from, j = 0; j < data.length; i += 4) { data[j++] = blocks[i]; data[j++] = blocks[i + 1]; } }
    mipmaps.push({ data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength), width: lw, height: lh });
    from += n;
  }
  const t = new THREE.CompressedTexture(mipmaps, w, h, alpha ? THREE.RGBA_S3TC_DXT5_Format : THREE.RGB_S3TC_DXT1_Format, THREE.UnsignedByteType);
  t.generateMipmaps = false;
  return finish(t);
}
