import { Vector2, WebGLRenderTarget } from 'three';

// Smooth edges, only where there are any. A canvas that smooths edges looks at every dot four times, in every picture, even if
// nothing but a finished picture is laid onto it, which has no edges left to smooth. So the canvas no longer does it. Whoever
// draws shapes straight onto the screen puts begin() and end() around it and gets the same four looks, dot for dot.
export class Edges {
  constructor(renderer) {
    this.renderer = renderer;
    this.size = new Vector2();
    this.target = new WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.target.isXRRenderTarget = true; // three.js then draws exactly as it does onto the canvas: same colours, same tone
    this.target.texture.colorSpace = renderer.outputColorSpace;
  }

  begin() {
    const { renderer, target } = this, { x, y } = renderer.getDrawingBufferSize(this.size);
    if (!this.frame || target.width !== x || target.height !== y) this.make(x, y);
    renderer.setRenderTarget(target);
    return target;
  }

  end() {
    this.lay();
    this.renderer.setRenderTarget(null);
  }

  make(w, h) {
    const { renderer, target } = this, gl = renderer.getContext();
    for (const format of [gl.RGB8, gl.RGBA8]) { // the canvas takes only its own kind, and which one that is depends on the browser
      this.free();
      this.frame = this.buffer(w, h, 4, format);
      while (gl.getError());
      this.lay();
      if (!gl.getError()) break;
      this.between = this.buffer(w, h, 0, format); // takes any kind, but needs one more step
    }
    target.setSize(w, h);
    renderer.setRenderTargetFramebuffer(target, this.frame);
  }

  buffer(w, h, looks, format) {
    const { renderer, made = (this.made = []) } = this, gl = renderer.getContext(), frame = gl.createFramebuffer();
    renderer.state.bindFramebuffer(gl.FRAMEBUFFER, frame);
    for (const [kind, at] of looks ? [[format, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] : [[format, gl.COLOR_ATTACHMENT0]]) {
      const b = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, b);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, looks, kind, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b);
      made.push(() => gl.deleteRenderbuffer(b));
    }
    made.push(() => gl.deleteFramebuffer(frame));
    return Object.assign(frame, { w, h });
  }

  free() {
    const { renderer, made = [] } = this;
    renderer.setRenderTarget(null);
    made.splice(0).forEach((away) => away());
    this.frame = this.between = null;
  }

  /** Melts the four looks together and lays the result onto the canvas. */
  lay() {
    const { frame, between, renderer: { state } } = this, gl = this.renderer.getContext(), { w, h } = frame;
    for (const [from, to] of between ? [[frame, between], [between, null]] : [[frame, null]]) {
      state.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
      state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }
}

/** Is there anything to see in this group? */
export function shows(group) {
  let any = false;
  group.traverseVisible((o) => { any ||= !!(o.isMesh || o.isPoints || o.isLine); });
  return any;
}
