// Holds the frame rate by drawing fewer pixels when a device struggles, never by removing content.
// It only trusts lasting trouble, and takes a step back if fewer pixels turn out not to help
// (a busy computer, or a screen that is capped by a battery saver).
const FRAME = 1000 / 60;
const WINDOW = 60;

export class QualityGovernor {
  constructor(resize) {
    this.resize = resize;
    this.max = 0.72; // finish.js rebuilds the full sharpness from several smaller frames, so more would be wasted
    this.scale = this.max;
    this.samples = [];
    this.pause = 2;
    this.clock = 0;
    this.bad = this.good = 0;
    this.trial = null; // { from, time }: sharpness was just lowered, did it help?
    this.holdUntil = 0; // no more lowering before this moment…
    this.hold = 20; // …for longer each time it did not help
    this.ceiling = Infinity; // sharpness that proved too heavy, worth another try later
    this.retryAt = 0;
    this.patience = 20;
    this.hot = 0; // for how long even the smallest picture has been too much: a warm laptop slows down after some minutes
    this.tired = false;
    this.breath = 12;
  }

  setSize(width, height) {
    this.width = width;
    this.height = height;
    this.least = Math.min(this.max, Math.max(0.44, 300 / Math.min(width, height)));
    this.min = this.tired ? this.least * 0.85 : this.least;
    this.scale = Math.min(this.max, Math.max(this.min, this.scale));
    this.resize(width, height, this.scale);
  }

  /** Times a few frames on this GPU. Other pages load at the same moment, so only a clear verdict counts. */
  calibrate(gl, draw) {
    const pixel = new Uint8Array(4), run = (n) => { for (let i = 0; i < n; i++) draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); };
    run(4);
    let best = Infinity;
    for (let i = 0; i < 5; i++) { const t = performance.now(); run(2); best = Math.min(best, (performance.now() - t) / 2); }
    this.measured = +best.toFixed(1);
    if (best > FRAME * 0.75) this.set(this.min); // begin gently: the first seconds must flow. Where there is room, sharpness comes back by itself
  }

  /** Where the graphics card tells how long it really worked, that is a far better judge than the clock on the wall. */
  watch(gl) {
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!timer) return;
    this.timer = { gl, E: timer, waiting: null, wait: 0, times: [], easy: 0 };
  }

  begin() {
    const t = this.timer;
    if (!t || t.waiting || t.wait-- > 0) return;
    t.gl.beginQuery(t.E.TIME_ELAPSED_EXT, (t.waiting = t.gl.createQuery()));
    t.running = true;
  }

  end() {
    const t = this.timer;
    if (t && t.running) { t.gl.endQuery(t.E.TIME_ELAPSED_EXT); t.running = false; }
  }

  /** What did the last weighed picture cost? Only ask before drawing: a new sharpness empties the canvas, and an empty canvas would be seen as a black flash. */
  read() {
    const t = this.timer;
    if (!t || !t.waiting) return;
    if (!t.gl.getQueryParameter(t.waiting, t.gl.QUERY_RESULT_AVAILABLE)) return;
    const ms = t.gl.getQueryParameter(t.waiting, t.gl.QUERY_RESULT) / 1e6, broken = t.gl.getParameter(t.E.GPU_DISJOINT_EXT);
    t.gl.deleteQuery(t.waiting);
    t.waiting = null;
    t.wait = 3 + (t.times.length & 1); // now an even, now an odd frame: they do different work
    if (!broken && ms > 0) this.weigh(ms);
  }

  /** The browser needs some time of its own, so a picture should be done well before the next one is due. */
  weigh(ms) {
    const t = this.timer;
    if (this.pause > 0) { t.times.length = 0; return; }
    t.times.push(ms);
    if (t.times.length < 12) return;
    const cost = t.times.sort((a, b) => a - b)[7];
    t.times = [];
    this.cost = +cost.toFixed(1);
    if (this.relieve(cost)) return;
    if (this.clock > this.retryAt) this.ceiling = Infinity;
    if (cost > 12.9 && this.scale > this.min + 0.001) {
      t.easy = 0;
      this.ceiling = this.scale;
      this.retryAt = this.clock + this.patience;
      this.patience = Math.min(600, this.patience * 2);
      this.set(this.scale * Math.max(0.8, 1 - (cost - 12.1) / cost));
    } else if (cost < 10.6 && this.scale < this.max - 0.01) {
      const next = Math.min(this.max, this.scale + 0.05);
      if (++t.easy >= 3 && next < this.ceiling - 0.01) { t.easy = 0; this.set(next); }
    } else t.easy = 0;
  }

  /** Flowing comes before sharp: a little softer while the machine is too warm to keep up, and back as soon as it has recovered. */
  relieve(cost) {
    if (!this.tired) {
      this.hot = cost > 15.3 && this.scale <= this.min + 0.001 ? this.hot + 1 : 0;
      if (this.hot < 3) return false;
    } else {
      this.hot = cost < 11.6 && this.clock > this.until ? this.hot + 1 : 0;
      if (this.hot < 4) return this.scale <= this.min + 0.001; // no sharper picture while it is tired
    }
    this.tired = !this.tired;
    this.hot = 0;
    this.until = this.clock + (this.breath = Math.min(240, this.breath * 1.6));
    this.min = this.tired ? this.least * 0.85 : this.least;
    this.set(this.min);
    return true;
  }

  rest(seconds) {
    this.pause = Math.max(this.pause, seconds);
    this.samples.length = this.bad = this.good = 0;
    this.trial = null;
  }

  update(dt) {
    if (dt <= 0 || dt > 0.25) return this.rest(1); // the tab was asleep
    this.clock += dt;
    this.pause -= dt;
    if (this.pause > 0 || this.timer) return;
    this.samples.push(Math.min(dt * 1000, 50)); // one long hiccup must not outweigh a whole second
    if (this.samples.length < WINDOW) return;
    const mean = this.samples.reduce((a, b) => a + b) / WINDOW; // rises with a low rate and with stutter alike
    this.samples = [];
    if (this.clock > this.retryAt) this.ceiling = Infinity;
    if (this.trial) {
      const { from, time, means } = this.trial;
      if (means.push(mean) < 3) return; // judge it over three seconds, not over one
      this.trial = null;
      if ((means[0] + means[1] + means[2]) / 3 > time - Math.max(0.2, (time - FRAME) * 0.25)) { // no gain: give the sharpness back
        this.holdUntil = this.clock + this.hold;
        this.hold = Math.min(600, this.hold * 2);
        return this.set(from);
      }
    }
    if (mean > FRAME * 1.07) {
      this.good = 0;
      if (++this.bad < (mean > FRAME * 1.25 ? 2 : 3) || this.clock < this.holdUntil || this.scale <= this.min + 0.001) return;
      this.bad = 0;
      this.ceiling = this.scale;
      this.retryAt = this.clock + this.patience;
      this.patience = Math.min(600, this.patience * 2);
      this.trial = { from: this.scale, time: mean, means: [] };
      this.set(this.scale * Math.max(0.62, Math.min(0.88, Math.sqrt((FRAME * 0.95) / mean))));
    } else {
      this.bad = 0;
      if (mean > FRAME * 1.04 || ++this.good < 4) return;
      this.good = 0;
      const next = Math.min(this.max, this.scale + 0.1);
      if (this.scale < this.max - 0.02 && next < this.ceiling - 0.01) this.set(next);
    }
  }

  /** On the way into another world everything rushes past, and a second picture is laid over this one: fewer dots, until the camera stands again. */
  hurry(on) {
    if (on === !!this.hurried) return;
    this.hurried = on;
    this.pause = 1.5;
    this.resize(this.width, this.height, on ? Math.min(this.scale, this.tired ? 0.32 : 0.36) : this.scale);
  }

  set(value) {
    if (this.hurried) return;
    const next = Math.min(this.max, Math.max(this.min, value));
    if (Math.abs(next - this.scale) < 0.001) return;
    this.scale = next;
    this.pause = 0.5;
    this.resize(this.width, this.height, next);
  }
}
