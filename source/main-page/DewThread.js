/** Where one is: three drops of dew on one thread, a little world in each (rendered in Blender: Jungle-Blender-Source/work/drops).
 *  The drop of the world one stands in is awake, big and heavy, the others sleep. On the way a light runs along the thread from
 *  drop to drop, and behind it the thread grows: leaves out of the jungle, frost around the ice, dew towards the ocean.
 *  The thread is a real string: it sags under what hangs on it, and it swings when it is touched. */
const WORLDS = [
  { sheet: '/dew/jungle.webp', glow: [150, 214, 96] },
  { sheet: '/dew/snow.webp', glow: [170, 208, 255] },
  { sheet: '/dew/ocean.webp', glow: [72, 186, 246] },
];
const CELL = 136, COLUMNS = 10, FRAMES = 60, SECONDS = 9; // the pictures of a world, and how long its round takes
const HEIGHT = 112, EDGE = 58, LINE = 15, LINE_SLIM = 5, ROW = 28; // of the whole thing; from its end to the first drop; from the top to the thread; how high the painted rows are
const NODES = 57, PULL = 3600, REST = 2.3; // the string: how tight it is, how soon it is still
const SLEEPS = 23, WAKES = 47, OPEN = 55, TOUCHED = 35, SLIM = [16, 27]; // how big a drop is; the last two asleep and awake while something else needs the room
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;
const blend = (a, b, k) => a.map((v, i) => Math.round(mix(v, b[i], k)));
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const rand = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** the colour of the thread at u: 0 = jungle, 1 = snow, 2 = ocean */
const TINT = [[126, 200, 92], [186, 226, 160], [240, 248, 255], [186, 228, 255], [84, 194, 250]];
const tint = (u) => { const k = clamp(u, 0, 2) * 2, i = Math.min(3, Math.floor(k)); return blend(TINT[i], TINT[i + 1], k - i); };

/** What grows on it. [kind, place u, size, side, turn, colour 0..1] */
const GROWN = [];
for (let i = 0; i < 23; i++) GROWN.push(['leaf', 0.15 + i * 0.031 + 0.012 * rand(i), (6.2 + 5.2 * rand(i + 20)) * (1 - i * 0.017), i % 2 ? 1 : -1, 0.45 + 0.65 * rand(i + 40), rand(i + 60)]);
for (let i = 0; i < 4; i++) GROWN.push(['bloom', 0.26 + i * 0.135 + 0.03 * rand(i + 7), 1.9 + 0.7 * rand(i + 9), i % 2 ? 1 : -1, 0, rand(i + 13)]);
for (let i = 0; i < 46; i++) { const u = 0.66 + 0.74 * (i / 45); GROWN.push(['frost', u + 0.01 * rand(i + 80), (2.6 + 6.4 * rand(i + 90) ** 1.3) * (1 - 0.72 * Math.abs(u - 1.02) / 0.38), i % 2 ? 1 : -1, 0.70 + 0.65 * rand(i + 70), rand(i + 30)]); }
for (let i = 0; i < 14; i++) GROWN.push(['dew', 1.22 + i * 0.047 + 0.02 * rand(i + 11), 1.2 + 2.9 * rand(i + 5) ** 1.8, 1, 0, rand(i + 3)]);
const LEAF = typeof Path2D === 'undefined' ? null : new Path2D('M0,0 C.22,-.34 .66,-.36 1,0 C.66,.30 .24,.28 0,0Z');

/** the glow around a drop, painted once */
function halo(rgb) { const h = document.createElement('canvas'); h.width = h.height = 128; const c = h.getContext('2d'), g = c.createRadialGradient(64, 64, 18, 64, 64, 64); g.addColorStop(0, rgba(rgb, 0.42)); g.addColorStop(0.45, rgba(rgb, 0.16)); g.addColorStop(1, rgba(rgb, 0)); c.fillStyle = g; c.fillRect(0, 0, 128, 128); return h; }

export class DewThread {
  /** `root`: the element with the three `.meter-station`s in it; `hush()`: true while it has to stay away; `slim()`: true while there is little room */
  constructor(root, hush = () => false, slim = () => false) {
    this.root = root; this.hush = hush; this.slim = slim; this.top = LINE; this.thin = 0; this.stations = [...root.querySelectorAll('.meter-station')]; this.canvas = document.createElement('canvas'); this.canvas.className = 'dew-canvas'; root.prepend(this.canvas); this.c = this.canvas.getContext('2d');
    this.grown = this.grew = 0; this.place = this.seen = 0; // how far the thread has grown, and where one is: 0..2, both followed softly
    this.y = new Float32Array(NODES); this.v = new Float32Array(NODES); this.load = new Float32Array(NODES);
    this.drops = WORLDS.map((w, i) => ({ ...w, i, size: 0, grows: 0, turn: 0, swings: 0, jelly: 0, shakes: 0, clock: 0.12 + 0.2 * i, touched: false, sheets: null }));
    this.open = false; this.shown = 0; this.wanted = false; this.last = 0; this.drawn = 0; this.stir = 1e9; this.ring = null;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.stations.forEach((s, i) => { const touch = (on) => () => { this.drops[i].touched = on; this.stir = 0; }; s.addEventListener('pointerenter', touch(true)); s.addEventListener('pointerleave', touch(false)); s.addEventListener('focus', () => touch(s.matches(':focus-visible'))()); s.addEventListener('blur', touch(false)); });
    addEventListener('resize', () => this.resize()); this.resize();
    this.drops.forEach((d) => { const im = new Image(); im.decoding = 'async'; im.onload = () => this.shrink(d, im); im.src = d.sheet; });
    this.tick = this.tick.bind(this); requestAnimationFrame(this.tick);
  }

  /** Never drawn from much bigger pictures than needed: that would flicker. So each sheet is kept in half and quarter size too. */
  shrink(d, image) {
    d.sheets = []; let from = image;
    for (let cell = CELL; cell >= CELL / 4; cell /= 2) { if (cell < CELL || this.dots > 1.3) { const s = document.createElement('canvas'); s.width = COLUMNS * cell; s.height = (FRAMES / COLUMNS) * cell; const c = s.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(from, 0, 0, s.width, s.height); d.sheets.unshift([cell, s]); from = s; } }
    this.stir = 0;
  }

  resize() {
    this.dots = Math.min(2, devicePixelRatio || 1); this.width = Math.round(clamp(innerWidth * 0.31, 330, 460)); this.step = (this.width - 2 * EDGE) / 2; this.gap = this.width / (NODES - 1);
    this.canvas.width = Math.round(this.width * this.dots); this.canvas.height = Math.round(HEIGHT * this.dots); this.canvas.style.width = this.root.style.width = this.width + 'px'; this.canvas.style.height = HEIGHT + 'px';
    this.stations.forEach((s, i) => (s.style.left = EDGE + i * this.step + 'px')); this.box = null; this.stir = 0; this.paint();
  }

  /** From outside: how far the way has been gone (the thread grows), and in which world one is, on the way between two of them a part. */
  at(grown, place) { if (Math.abs(grown - this.grown) > 1e-4 || Math.abs(place - this.place) > 1e-4) this.stir = 0; this.grown = grown; this.place = place; }
  show(on) { this.wanted = on; this.stir = 0; }
  travelling(on) { if (this.open !== on) { this.open = on; this.stir = 0; this.root.classList.toggle('scrolling', on); } }

  /** The mouse brushes past: the thread gives way and swings. x, y on the screen, dx, dy how it moved. */
  brush(x, y, dx, dy) {
    const box = this.box || (this.box = this.root.getBoundingClientRect()); if (!this.shown || y > box.top + HEIGHT || x < box.left - 20 || x > box.right + 20) return;
    const at = (x - box.left) / this.gap, j = Math.round(at); if (j < 1 || j > NODES - 2) return; const near = Math.exp(-(((y - box.top - this.top - this.y[j]) / 16) ** 2)) * clamp(Math.hypot(dx, dy) / 6);
    if (near > 0.05) { for (let i = Math.max(1, j - 5); i < Math.min(NODES - 1, j + 6); i++) this.v[i] += clamp(dy, -9, 9) * 9 * near * Math.exp(-(((i - at) / 2.2) ** 2)); this.stir = 0; }
    for (const d of this.drops) { const px = EDGE + d.i * this.step, py = this.top + this.level(px) + d.size * 0.5, k = Math.exp(-(((x - box.left - px) ** 2 + (y - box.top - py) ** 2) / (d.size * 0.7) ** 2)); if (k > 0.05) { d.swings -= clamp(dx, -14, 14) * 0.16 * k; this.stir = 0; } }
  }

  /** Scrolling stirs the air a little. */
  breeze(way) { if (!this.shown || this.still) return; for (const d of this.drops) d.swings += way * 0.10 * (1 - 0.25 * d.i); this.v[8 + Math.floor(40 * Math.random())] -= way * 5; if (this.stir > 1) this.stir = 0; }

  level(x) { const k = clamp(x / this.gap, 0, NODES - 1.001), i = Math.floor(k); return mix(this.y[i], this.y[i + 1], k - i); }

  tick(now) {
    requestAnimationFrame(this.tick); const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016); this.last = now; this.stir += dt; const here = this.wanted && !this.hush(); if (here !== this.here) { this.here = here; this.stir = 0; this.root.classList.toggle('here', here); } const slim = !this.open && !this.drops.some((d) => d.touched) && this.slim(); if (slim !== this.isSlim) { this.isSlim = slim; this.stir = 0; this.root.classList.toggle('slim', slim); } if (!here && this.shown === 0) return;
    // while nothing happens only the world in the drop goes on, and for that twenty pictures a second are plenty
    const calm = this.stir > 3.5; if (calm && (this.still || now - this.drawn < 48)) return;
    if (this.open && (this.odd = !this.odd)) return; // on a journey the worlds need all the strength there is: every second picture will do
    const passed = Math.min(0.1, (now - this.drawn) / 1000); this.drawn = now; this.move(passed, calm); this.draw();
  }

  move(dt, calm) {
    const soft = (k) => 1 - Math.exp(-dt * k); this.shown = clamp(this.shown + (this.here ? dt / 1.6 : -dt / 0.4)); this.grew += (this.grown - this.grew) * soft(9); this.seen += (this.place - this.seen) * soft(12); if (Math.abs(this.place - this.seen) < 1e-3) this.seen = this.place;
    this.thin += ((this.isSlim ? 1 : 0) - this.thin) * soft(5); this.top = mix(LINE, LINE_SLIM, this.thin);
    const away = Math.abs(this.seen - Math.round(this.seen)); this.light = ease(0.02, 0.12, away) * ease(0, 0.4, this.shown);
    for (const d of this.drops) {
      const near = ease(0.46, 0.04, Math.abs(this.seen - d.i)), awake = Math.max(near, d.touched ? 0.55 : 0), born = ease(0.15 + 0.18 * d.i, 0.62 + 0.18 * d.i, this.shown);
      const want = born * (this.isSlim ? mix(SLIM[0], SLIM[1], near) : mix(d.touched ? TOUCHED : SLEEPS, this.open || d.touched ? OPEN : WAKES, near)), was = d.near || 0; d.near = near; d.awake = awake;
      if (was < 0.9 && near >= 0.9 && this.shown > 0.9) { this.ring = { i: d.i, t: 0 }; d.shakes += 2.6; }
      d.clock = (d.clock + (dt / SECONDS) * awake) % 1;
      if (!calm) { // the size is a soft spring, the skin of water trembles after it, and the drop hangs like a pendulum
        for (let q = 0; q < 3; q++) { const h = dt / 3, a = (want - d.size) * 95 - d.grows * 15; d.grows += a * h; d.size += d.grows * h; if (d.size < 0) { d.size = 0; d.grows = Math.max(0, d.grows); } d.shakes += (-d.jelly * 260 - d.shakes * 7 + a * 0.010) * h; d.jelly += d.shakes * h; d.swings += (-d.turn * 46 - d.swings * 2.0) * h; d.turn += d.swings * h; }
        d.jelly = clamp(d.jelly, -0.16, 0.16); d.turn = clamp(d.turn, -0.6, 0.6); const below = Math.round(this.top + this.level(EDGE + d.i * this.step) + d.size + 4); if (below !== d.below) { d.below = below; this.stations[d.i].style.setProperty('--below', below + 'px'); }
      }
    }
    if (calm) return;
    const run = (this.seen - (this.was ?? this.seen)) / Math.max(dt, 0.004); this.was = this.seen; for (const d of this.drops) d.swings -= clamp(run, -3, 3) * 0.9 * dt * Math.exp(-(((this.seen - d.i) / 0.5) ** 2));
    this.load.fill(4); const put = (x, w) => { const k = x / this.gap, i = Math.floor(k); this.load[i] += w * (1 - k + i); this.load[i + 1] += w * (k - i); };
    for (const d of this.drops) put(EDGE + d.i * this.step, 1.9 * d.size ** 1.9); put(EDGE + this.seen * this.step, 1500 * this.light);
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n, { y, v, load } = this; for (let q = 0; q < n; q++) { for (let i = 1; i < NODES - 1; i++) v[i] += (PULL * (y[i - 1] + y[i + 1] - 2 * y[i]) + load[i] - v[i] * REST * 2) * h; for (let i = 1; i < NODES - 1; i++) y[i] += v[i] * h; }
  }

  /** What hardly changes is painted once and flat, in three rows: the bare thread, what it turns into, and what has grown
   *  up on it. Afterwards these rows are only bent along the thread; painting every leaf anew would cost the worlds their
   *  smoothness. */
  paint() {
    const { width: W, dots } = this, X = (u) => EDGE + u * this.step, flat = (this.flat = document.createElement('canvas')), c = (this.f = flat.getContext('2d')); this.row = Math.round(ROW * dots); flat.width = Math.round(W * dots); flat.height = 3 * this.row; this.ripe = GROWN.map(() => false);
    const on = (row) => { c.setTransform(dots, 0, 0, dots, 0, (row + 0.5) * this.row); c.lineCap = 'round'; c.lineJoin = 'round'; }, fade = (rgb, k) => { const g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, rgba(rgb, 0)); g.addColorStop(0.13, rgba(rgb, k)); g.addColorStop(0.87, rgba(rgb, k)); g.addColorStop(1, rgba(rgb, 0)); return g; }, straight = (x0, x1, y, wide, style) => { c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.lineWidth = wide; c.strokeStyle = style; c.stroke(); };
    on(0); straight(0, W, 1, 2.6, fade([4, 14, 24], 0.20)); straight(0, W, 0, 1, fade([255, 255, 255], 0.55));
    on(1); const g = c.createLinearGradient(X(0), 0, X(2), 0); for (let i = 0; i < 5; i++) g.addColorStop(i / 4, rgba(TINT[i], 0.95)); straight(X(0), X(2), 0, 1.7, g);
    c.beginPath(); for (let u = 0; u <= 0.86; u += 0.012) { const y = 1.9 * Math.sin(u * 46) * ease(0, 0.08, u) * ease(0.86, 0.60, u); u ? c.lineTo(X(u), y) : c.moveTo(X(u), y); } c.lineWidth = 1.05; c.strokeStyle = 'rgba(92,150,62,0.95)'; c.stroke(); // a second shoot winds around the first
    on(2);
  }

  /** One of the things that grow on it, k of the way grown up; `slope`: how the thread leans there. */
  sprout(c, [kind, u, size, side, lean, hue], k, x, y, slope) {
    const s = size * (1 + 1.7 * (k - 1) ** 3 + 0.7 * (k - 1) ** 2); if (s < 0.2) return;
    if (kind === 'leaf') { const cold = ease(0.55, 0.86, u), body = blend(blend([84, 150, 48], [164, 208, 82], hue), [226, 242, 246], cold); c.save(); c.translate(x, y); c.rotate(slope + side * lean + (1 - k) * side * 0.9); c.scale(s, s * side); c.fillStyle = 'rgba(6,20,10,0.25)'; c.translate(0.06, 0.12 * side); c.fill(LEAF); c.translate(-0.06, -0.12 * side); c.fillStyle = rgba(body, 1); c.fill(LEAF); c.beginPath(); c.moveTo(0, 0); c.lineTo(0.86, -0.02); c.lineWidth = 0.07; c.strokeStyle = rgba(blend(body, [255, 255, 230], 0.55), 0.9); c.stroke(); c.restore(); }
    else if (kind === 'bloom') { const oy = y + side * 3.4 * k; for (let p = 0; p < 5; p++) { const a = (p / 5) * TAU + hue * 3; c.beginPath(); c.ellipse(x + Math.cos(a) * s * 0.72, oy + Math.sin(a) * s * 0.72, s * 0.62, s * 0.42, a, 0, TAU); c.fillStyle = hue > 0.5 ? '#fff3d8' : '#ffd9c2'; c.fill(); } c.beginPath(); c.arc(x, oy, s * 0.36, 0, TAU); c.fillStyle = '#f3a83c'; c.fill(); }
    else if (kind === 'frost') { const dx = Math.cos(lean * 1.2) * s, dy = side * Math.sin(lean * 1.2) * s; c.beginPath(); c.moveTo(x, y); c.lineTo(x + dx, y + dy); c.moveTo(x + dx * 0.42, y + dy * 0.42); c.lineTo(x + dx * 0.42 + s * 0.34, y + dy * 0.42 + side * s * 0.05); c.moveTo(x + dx * 0.55, y + dy * 0.55); c.lineTo(x + dx * 0.55 - s * 0.10, y + dy * 0.55 + side * s * 0.30); c.lineWidth = 0.85; c.strokeStyle = `rgba(244,250,255,${0.55 + 0.4 * hue})`; c.stroke(); }
    else { c.beginPath(); c.ellipse(x, y + s * 0.85, s * 0.92, s * 1.06, 0, 0, TAU); c.fillStyle = 'rgba(150,216,252,0.55)'; c.fill(); c.lineWidth = 0.6; c.strokeStyle = 'rgba(238,250,255,0.9)'; c.stroke(); c.beginPath(); c.arc(x - s * 0.28, y + s * 0.45, Math.max(0.35, s * 0.24), 0, TAU); c.fillStyle = '#fff'; c.fill(); }
  }

  /** What has grown up since the last picture comes onto the third row; if something shrinks again, the row is painted anew. */
  ripen() {
    const { ripe, f } = this, up = (i) => this.grew - GROWN[i][1] >= 0.07; if (ripe.some((r, i) => r && !up(i))) { f.clearRect(0, -ROW / 2, this.width, ROW); ripe.fill(false); }
    for (let i = 0; i < GROWN.length; i++) if (!ripe[i] && up(i)) { ripe[i] = true; this.sprout(f, GROWN[i], 1, EDGE + GROWN[i][1] * this.step, 0, 0); }
  }

  /** A row, bent along the thread from x0 to x1: narrow strips, each leaning as the thread does there. */
  bend(row, x0, x1) {
    const { c, dots, flat, row: high } = this, wide = Math.round(8 * dots), last = Math.min(flat.width, Math.round(x1 * dots)); let x = Math.max(0, Math.round(x0 * dots)), y = (this.top + this.level(x / dots)) * dots;
    while (x < last) { const w = Math.min(wide, last - x), z = (this.top + this.level((x + w) / dots)) * dots; c.setTransform(1, (z - y) / w, 0, 1, x, y - high / 2); c.drawImage(flat, x, row * high, w, high, 0, 0, w, high); x += w; y = z; }
    c.setTransform(dots, 0, 0, dots, 0, 0);
  }

  draw() {
    const { c, width: W, dots } = this, X = (u) => EDGE + u * this.step; c.setTransform(dots, 0, 0, dots, 0, 0); c.clearRect(0, 0, W, HEIGHT); if (!this.shown) return; c.lineCap = 'round'; c.lineJoin = 'round';
    const half = (W / 2) * ease(0, 0.45, this.shown), a = W / 2 - half, b = W / 2 + half; if (b - a < 1) return; this.bend(0, a, b); // the bare thread, from its middle to both ends, where it is lost in the air
    if (this.grew > 0.004) { // what has grown on it so far
      const end = Math.min(X(this.grew), b); this.bend(1, Math.max(a, X(0) - 1), end); this.ripen(); this.bend(2, Math.max(a, X(0)), Math.min(b, end + 12));
      GROWN.forEach((g, i) => { const k = clamp((this.grew - g[1]) / 0.07), x = X(g[1]); if (k > 0 && !this.ripe[i]) this.sprout(c, g, k, x, this.top + this.level(x), Math.atan2(this.level(x + 4) - this.level(x - 4), 8)); });
    }
    for (const d of this.drops) if (d.size > 1) this.hang(d, X(d.i));
    if (this.light > 0.01) { // the light on its way
      const x = X(this.seen), y = this.top + this.level(x), t = tint(this.seen), g = c.createRadialGradient(x, y, 0, x, y, 17); g.addColorStop(0, rgba(t, 0.75 * this.light)); g.addColorStop(0.35, rgba(t, 0.28 * this.light)); g.addColorStop(1, rgba(t, 0)); c.fillStyle = g; c.fillRect(x - 17, y - 17, 34, 34); c.beginPath(); c.arc(x, y, 2.6 + 0.8 * this.light, 0, TAU); c.fillStyle = `rgba(255,255,255,${this.light})`; c.fill();
    }
  }

  hang(d, x) {
    const c = this.c, y = this.top + this.level(x), s = d.size, wide = s * (1 + d.jelly), high = s * (1 - d.jelly), glow = d.near * ease(0.6, 1, this.shown); c.save(); c.translate(x, y); c.rotate(d.turn);
    if (glow > 0.01) { const r = s * 1.05; c.globalAlpha = glow; c.drawImage(d.halo || (d.halo = halo(d.glow)), -r, s * 0.56 - r, 2 * r, 2 * r); c.globalAlpha = 1; }
    if (this.ring && this.ring.i === d.i) { const t = (this.ring.t += 0.019); if (t >= 1) this.ring = null; else { c.beginPath(); c.arc(0, s * 0.56, s * (0.46 + 0.75 * (1 - (1 - t) ** 2.4)), 0, TAU); c.lineWidth = 1.4 * (1 - t); c.strokeStyle = rgba(blend(d.glow, [255, 255, 255], 0.5), 0.7 * (1 - t)); c.stroke(); } }
    if (d.sheets) { // two neighbouring pictures melt into each other, so that the round is smooth
      const need = s * this.dots, [cell, sheet] = d.sheets.find(([q]) => q >= need) || d.sheets[d.sheets.length - 1], f = d.clock * FRAMES, i = Math.floor(f) % FRAMES, k = f - Math.floor(f), put = (n) => c.drawImage(sheet, (n % COLUMNS) * cell, Math.floor(n / COLUMNS) * cell, cell, cell, -wide / 2, -high * 0.035, wide, high), dim = 0.9 + 0.1 * d.awake;
      c.globalAlpha = dim; put(i); if (k > 0.04 && d.awake > 0) { c.globalAlpha = dim * k; put((i + 1) % FRAMES); } c.globalAlpha = 1;
    }
    c.beginPath(); c.ellipse(0, 0.6, 1.5 + s * 0.014, 1.2 + s * 0.010, 0, 0, TAU); c.fillStyle = '#f6fbff'; c.fill(); c.restore(); // where it holds on to the thread
  }
}
