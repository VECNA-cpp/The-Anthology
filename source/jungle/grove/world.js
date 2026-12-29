import * as THREE from 'three';
import { air, callSap, noiseTexture } from './shared.js';
import { buildGrove, loadGrove } from './grove.js';
import { createPool, createSpring, FALL } from './water.js';
import { createBackdrop, createPollen, createSunbeams } from './air.js';
import { createFar } from './far.js';
import { Butterflies } from './butterflies.js';
import { createHalo, Dust, Spark } from './spark.js';
import { END, Film, LAST, STOPS } from './film.js';
import { Story } from './story.js';
import { Giants } from './giants.js';
import { Egrets } from './egret.js';
import { Snow } from './snow.js';
import { Words } from './words.js';
import { Finish } from './finish.js';
import { QualityGovernor } from './QualityGovernor.js';
import { squeezer } from './compress.js';
import { breathe, rehearse } from '../../../src/rehearse.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const V = (...a) => new THREE.Vector3(...a);
// One day in the forest, told along with the story: cool mist in the morning, high sun, golden evening, and then the frost.
const HOURS = [
  { at: 0, warm: [1.04, 0.98, 0.90], sun: 0.62, sky: [0.84, 0.97, 1.10], fog: 0.044 },
  { at: 1.6, warm: [1.0, 1.0, 0.98], sun: 0.95, sky: [0.97, 1.02, 1.03], fog: 0.031 },
  { at: 3.4, warm: [1.0, 1.0, 0.97], sun: 1.16, sky: [1.05, 1.07, 1.02], fog: 0.026 },
  { at: 5, warm: [1.16, 0.93, 0.70], sun: 1.12, sky: [1.03, 0.95, 0.86], fog: 0.029 },
  { at: 6, warm: [1.42, 0.86, 0.46], sun: 1.10, sky: [0.98, 0.80, 0.72], fog: 0.034 },
  { at: 6.55, warm: [0.96, 0.88, 0.90], sun: 0.62, sky: [0.80, 0.88, 1.02], fog: 0.034 },
  { at: 7, warm: [0.86, 0.95, 1.12], sun: 0.66, sky: [0.96, 1.08, 1.26], fog: 0.029 },
];
const hour = { warm: V(), sky: V(), sun: 1, fog: 0.03 }, later = V();
function hourAt(at) {
  let i = 0;
  while (i < HOURS.length - 2 && at > HOURS[i + 1].at) i++;
  const a = HOURS[i], b = HOURS[i + 1], k = smooth(a.at, b.at, at);
  hour.warm.fromArray(a.warm).lerp(later.fromArray(b.warm), k);
  hour.sky.fromArray(a.sky).lerp(later.fromArray(b.sky), k);
  hour.sun = a.sun + (b.sun - a.sun) * k;
  hour.fog = a.fog + (b.fog - a.fog) * k;
  return hour;
}

/** THE SOURCE: an ancient tree, the spring between its roots, and a light that wakes them. */
export class GroveWorld {
  constructor(canvas) {
    this.canvas = canvas;
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }));
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the film curve in finish.js writes display colours itself
    renderer.autoClear = false;
    renderer.info.autoReset = false;
    renderer.setClearColor(0x000000, 1);
    // Near things first: whatever they hide is then never painted at all.
    renderer.setOpaqueSort((a, b) => a.renderOrder - b.renderOrder || (a.object.far || 0) - (b.object.far || 0) || a.id - b.id);
    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = false;
    this.camera = new THREE.PerspectiveCamera(42, 1.78, 0.12, 160);
    this.finish = new Finish(renderer);
    this.pixels = { value: 720 };
    this.governor = new QualityGovernor((w, h, scale) => this.resize(w, h, scale));
    this.pointer = { x: 0, y: 0 };
    this.ray = new THREE.Ray();
    this.time = 40;
    this.dawn = 0;
    this.crown = 0; // how far the leaves above have opened
    this.rain = [];
    this.roots = new Set(); // the places whose root has been woken
    this.memory = 0; // how much of that the tree still remembers
    this.bloom = 0; // 1 when all six are awake, then slowly fading
    this.later = [];
    this.playing = false;
    this.story = new Story();
    this.ready = false;
  }

  async load(onProgress) {
    squeezer(this.renderer);
    const noise = noiseTexture();
    const [files, words, giants, egret] = await Promise.all([loadGrove(this.renderer, (p) => onProgress(p * 84)), Words.load(() => {}), Giants.load(this.renderer), Egrets.load()]);
    const steps = (this.steps = [['files', performance.now()]]), step = (n) => steps.push([n, performance.now()]);
    const grove = buildGrove(files, noise);
    const { solidAt, common } = grove;
    this.solidAt = solidAt;
    this.film = new Film(this.camera, solidAt);
    this.pool = createPool(noise, common, { texture: this.finish.mirror.texture, view: this.finish.mirrorView });
    this.dust = new Dust(this.pixels, this.finish);
    this.spark = new Spark(this.film, solidAt, this.dust, this.pixels, this.finish);
    this.giants = new Giants(giants, noise, files.textures);
    this.egrets = new Egrets(egret, this.finish);
    this.egrets.onLeave = (at) => { for (const [x, y, k, t] of [[0, 0, 0.34, 0], [0.06, 0.1, 0.22, 0.2], [-0.3, 0.35, 0.16, 0.42]]) this.later.push({ at: this.time + t, run: () => this.pool.touch(at.x + x, at.y + y, k) }); this.onSound('wings', 1); };
    this.egrets.onLand = (at) => { this.pool.touch(at.x, at.y, 0.26); this.onSound('water', 0.3); };
    this.snow = new Snow(this.finish);
    this.words = new Words(words, files.textures, common, this.finish);
    this.spark.words = this.words;
    this.butterflies = new Butterflies(files.meta.perches, common, solidAt, this.finish);
    this.blocks = grove.group.children;
    this.pieces = [];
    grove.group.traverse((m) => m.pieces && this.pieces.push(m));
    this.scene.add(grove.group, createBackdrop(), this.pool.mesh, createSpring(noise), createPollen(this.pixels), this.dust.points, this.spark.mesh, this.butterflies.mesh, this.words.group, this.giants.group, this.egrets.reflection);
    if (files.meta.far) this.scene.add(createFar(files));
    this.finish.rays.add(createSunbeams(noise, this.finish.distance), createHalo(this.finish.distance));
    this.governor.setSize(innerWidth, innerHeight);
    this.listen();
    onProgress(88);
    step('built');
    // Draw every place once, so nothing has to be prepared while the camera travels.
    air.uSunlight.value = 1;
    this.snow.amount.value = 1;
    this.spark.power = 1;
    this.words.show(true);
    this.giants.show();
    this.egrets.show();
    this.film.opening = 1;
    const place = (i) => { this.film.at = i; this.film.update(0, this.pointer); this.draw(); };
    await rehearse(this.renderer, () => STOPS.forEach((_, i) => place(i)));
    this.finish.again(); // the rehearsal left no picture to build on
    onProgress(96);
    step('compiled');
    for (let i = 0; i < STOPS.length; i++) { place(i); await breathe(); }
    step('drawn');
    this.words.show(false);
    this.film.at = 0;
    this.film.update(0, this.pointer);
    this.governor.calibrate(this.renderer.getContext(), () => this.draw());
    this.governor.watch(this.renderer.getContext());
    this.spark.power = 0;
    this.film.start();
    this.light();
    this.film.update(0, this.pointer);
    this.draw();
    step('ready');
    this.ready = true;
    onProgress(100);
  }

  resize(w, h, scale) {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    const pw = Math.round(w * ratio), ph = Math.round(h * ratio);
    this.finish.resize(pw, ph, Math.min(1, (scale * w) / pw));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.finish.w, this.finish.h, false); // the browser enlarges the finished picture for free
    air.uFine.value = Math.max(-1.25, Math.log2(Math.min(1, (scale * w) / pw)) - 0.05);
    this.pixels.value = ph * Math.min(1, (scale * w) / pw);
    this.camera.aspect = w / h;
    if (this.film) this.film.update(0, this.pointer);
  }

  listen() {
    let w = innerWidth, h = innerHeight, lastRing = 0;
    addEventListener('resize', () => { if (innerWidth && innerHeight) { w = innerWidth; h = innerHeight; this.governor.setSize(w, h); } });
    const p = this.pointer;
    const aim = (e) => { p.x = (e.clientX / w) * 2 - 1; p.y = 1 - (e.clientY / h) * 2; return this.aim(); };
    addEventListener('pointermove', (e) => {
      aim(e);
      this.spark.quiet = 0;
      if (this.time - lastRing < 0.14) return;
      const s = this.spark.reach(this.ray.origin, this.ray.direction);
      if (s.kind === 'water') { lastRing = this.time; this.pool.touch(s.position.x, s.position.y, 0.10); }
    }, { passive: true });
    let downX = 0, downY = 0;
    addEventListener('pointerdown', (e) => { if (e.target.closest && e.target.closest('button, a')) return; downX = e.clientX; downY = e.clientY; aim(e); this.spark.quiet = 0; this.touch(); }, { passive: true });
    this.canvas.addEventListener('pointerup', (e) => {
      const dx = e.clientX - downX, dy = e.clientY - downY;
      if (e.pointerType === 'touch' && Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx) * 1.4 && this.onSwipe) this.onSwipe(dy < 0 ? 'down' : 'up');
    });
  }

  aim() {
    const c = this.camera;
    this.ray.origin.copy(c.position);
    this.ray.direction.set(this.pointer.x, this.pointer.y, 0.5).unproject(c).sub(c.position).normalize();
    return this.ray;
  }

  /** A click: the light dives to that spot. Water answers with rings, wood with sap that runs through the whole tree. */
  touch() {
    this.onTouch();
    const s = this.spark.reach(this.aim().origin, this.ray.direction, 18), at = s.position.clone(), w = this.words.under(this.ray);
    if (w && w.distance < s.distance + 0.4) return this.answer(w);
    if (s.kind === 'water') {
      this.pool.touch(at.x, at.y, 0.46);
      this.burst(at, 16, 0.9);
      callSap(at, 0.7);
      this.onSound('water', 1);
      return;
    }
    if (s.kind === 'air') { this.burst(this.spark.at, 18, 1.0); this.wake(this.spark.at, 0.8); return; }
    this.touched = true;
    this.burst(at, 30, 1.3);
    this.wake(at, 1.25);
    if (this.film.index < LAST) this.remember(this.film.index);
  }

  /** The writing was touched: buds open, sap runs through the letters, a leaf flares up and lets its pollen go. */
  answer({ distance, place, leaf }) {
    const at = V().copy(this.ray.origin).addScaledVector(this.ray.direction, distance);
    this.words.touch(place, at);
    this.burst(at, leaf ? 34 : 24, leaf ? 0.9 : 1.1);
    callSap(at, leaf ? 0.6 : 1.1);
    if (leaf) leaf.flash = 1;
    this.onSound(leaf ? 'leaf' : 'wood', leaf ? leaf.k : 1);
  }

  /** Six titles, six roots, one tree. Each root stays awake once it was touched; the sixth wakes the whole tree. */
  remember(index) {
    if (this.roots.has(index) || this.bloom > 0.05) return;
    this.roots.add(index);
    this.giants.wake(index - 1, 1);
    const n = this.roots.size;
    this.onRoot(n, LAST);
    this.onRoots(this.roots, false);
    if (n < LAST) return;
    this.finale();
  }

  /** The whole forest is awake. */
  finale() {
    this.roots.clear();
    this.later.push({ at: this.time + 26, run: () => this.onRoots(this.roots, false) }); // and one day they sleep again
    this.later.push({ at: this.time + 1.4, run: () => {
      this.bloom = 1;
      this.crown = 1.6;
      this.onSound('awake');
      this.butterflies.dance(14);
      this.rain.push({ left: 170, next: 0.2 });
      callSap(V(FALL.x, FALL.y, 0.1), 1.6);
    } });
    for (let i = 0; i < 3; i++) this.later.push({ at: this.time + 3.2 + i * 2.4, run: () => callSap(V(-1.6 + i * 2.2, 1.2, 0.5), 1.5) });
  }

  /** Sap runs from here, the crown opens, and what it lets fall comes down as light. */
  wake(at, power) {
    callSap(at, power);
    this.onSound('wood', power);
    this.crown = Math.min(1.4, this.crown + power * 0.75);
    this.rain.push({ left: Math.round(16 * power), next: 0.5 });
  }

  burst(at, n, force) {
    const v = V();
    for (let i = 0; i < n; i++) {
      v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() * 0.8).normalize().multiplyScalar(force * (0.4 + Math.random() * 1.3));
      this.dust.throw(at, v, 1.1 + Math.random() * 1.8, -(0.012 + Math.random() * 0.018) * (0.7 + this.film.subject * 0.06));
    }
  }

  /** Seeds of light drift down through the picture; those that meet the pool leave a ring. */
  fall(dt) {
    const f = this.film, p = V(), v = V();
    for (const r of this.rain) {
      r.next -= dt;
      while (r.next < 0 && r.left > 0) {
        r.left--;
        r.next += (0.10 + Math.random() * 0.12) * (this.bloom > 0.3 ? 0.55 : 1);
        const far = f.subject * (0.35 + Math.random() * 0.75), side = (Math.random() - 0.5) * far * 0.95;
        p.copy(f.eye).addScaledVector(f.line, far).addScaledVector(f.right, side);
        p.z = Math.max(p.z, 0.2) + far * (0.32 + Math.random() * 0.12);
        const sink = 0.38 + Math.random() * 0.22;
        v.set(0.03, -0.03, -sink);
        let life = 0; // until it touches something
        const q = p.clone();
        while (life < 9 && q.z > 0 && this.solidAt(q) > 0.03) { life += 0.12; q.addScaledVector(v, 0.12); }
        this.dust.throw(p, v, life, (0.030 + Math.random() * 0.018) * (0.8 + far * 0.10));
        if (q.z <= 0.02) this.landing.push({ at: this.time + life, x: q.x, y: q.y });
      }
    }
    this.rain = this.rain.filter((r) => r.left > 0);
    this.landing = this.landing.filter((l) => { if (l.at > this.time) return true; this.pool.touch(l.x, l.y, 0.14); this.onSound('seed'); return false; });
  }
  landing = [];
  onSound = () => {};
  onRoot = () => {};
  onRoots = () => {};
  onPlace = () => {};
  shown = 0;
  onTouch = () => {};

  /** Travels to one of the places of the story. */
  go(index) { this.story.go(index); }

  /** The film has left one place behind and is on its way to another: the spring sends sap ahead. */
  turn(index) {
    this.shown = index;
    callSap(V(FALL.x, FALL.y, 0.1), 0.8);
    this.onSound('wood', 0.45);
    this.onPlace(index);
    if (index === LAST && !this.ended && this.film.at < LAST + 0.2) { this.ended = true; this.later.push({ at: this.time + 1.6, run: () => { this.egrets.fly(); if (this.bloom < 0.05) this.finale(); } }); } // the end of the story: everything answers at once
  }

  enter() {
    if (this.playing) return; // the portfolio announces the first visit twice
    this.later.push({ at: this.time + 7.5, run: () => this.egrets.fly() });
    this.playing = this.story.active = true;
    this.film.start();
    this.dawn = 0;
    this.governor.rest(1.5);
  }

  setActive(active) {
    this.last = 0;
    if (active) this.governor.rest(4);
  }

  /** Where the light is on screen, in pixels: the page hangs its whisper there. */
  whereIsLight(out) {
    const p = this.at || (this.at = V());
    p.copy(this.spark.at).project(this.camera);
    out.x = (p.x * 0.5 + 0.5) * innerWidth;
    out.y = (0.5 - p.y * 0.5) * innerHeight;
    return out;
  }

  light() {
    // The forest wakes in blue-grey shade, then the sun finds its way in. Afterwards clouds pass now and then.
    const t = this.time, clouds = 0.84 + 0.16 * Math.sin(t * 0.13) + 0.10 * Math.sin(t * 0.071 + 2);
    const h = hourAt(this.film.at), lift = this.film.lift, cold = (this.cold = Math.max(smooth(0, 1, this.film.at - LAST), Math.min(1, lift * 2.2)));
    air.uSunlight.value = smooth(0.10, 0.85, this.dawn) * clouds * (1 + this.crown * 0.65 * (1 - cold)) * h.sun;
    air.uSky.value.copy(h.sky).multiplyScalar(0.62 + 0.38 * smooth(0, 0.5, this.dawn) + this.crown * 0.10 + lift * 0.35);
    air.uWarm.value.copy(h.warm);
    air.uFog.value = h.fog + 0.030 * (1 - smooth(0.1, 0.9, this.dawn)) + 0.42 * smooth(0.35, 1, lift) ** 2;
    const front = Math.max(0, this.film.at - LAST, Math.min(1, lift * 2.5)); // the frost creeps, then it runs
    air.uCold.value.set(front <= 0 ? 0 : 0.6 + 7 * front + 105 * front ** 3.2, smooth(0.1, 0.95, cold), 0.85 * smooth(0.30, 0.95, lift));
    air.uGold.value = 0.40 * this.giants.lit + 0.60 * smooth(0, 0.35, this.bloom);
    air.uSap.value = (0.10 + 0.07 * this.memory) * smooth(0.5, 1, this.dawn) + 1.1 * smooth(0, 0.35, this.bloom);
  }

  draw() {
    const eye = air.uEye.value.copy(this.camera.position);
    for (const m of this.blocks) { const s = m.geometry.boundingSphere; if (s) m.far = Math.max(0, s.center.distanceTo(eye) - s.radius); }
    this.renderer.info.reset();
    this.finish.lens.focus.value = this.focus || this.film.subject;
    this.finish.lens.open.value = this.film.open;
    this.egrets.window(this.camera);
    this.finish.render(this.scene, this.camera, this.time, air.uEye, !this.film.dry, this.film.still, this.shutter, this.cold > 0.7);
  }

  frame(now) {
    const before = this.last, raw = this.last ? (now - this.last) / 1000 : 0, dt = Math.min(Math.max(raw, 0), 0.05), { film, spark } = this;
    this.last = now;
    this.shutter = before && raw > 0 ? Math.min(1, 0.0167 / raw) * 0.65 : 0; // a late picture must not smear further than the others
    for (const m of this.pieces) m.hurry = 1 + Math.min(1.4, Math.abs(film.speed) * 5); // nobody counts leaves in full flight
    this.time += dt;
    air.uTime.value = this.time;
    air.uRun.value += dt * (1 - smooth(0.04, 0.5, this.cold || 0));
    if (this.playing) this.dawn = Math.min(1, this.dawn + dt / 7);
    this.crown *= Math.exp(-dt * (this.bloom > 0.4 ? 0.04 : 0.32));
    this.bloom = Math.max(0, this.bloom - dt / 26);
    this.memory += (this.roots.size - this.memory) * (1 - Math.exp(-dt * 0.5));
    if (this.later.length) this.later = this.later.filter((l) => { if (l.at > this.time) return true; l.run(); return false; });
    this.light();
    this.story.update(dt, this.playing && film.still);
    film.update(this.playing ? dt : 0, this.pointer, this.story.goal);
    if (film.index !== this.shown) this.turn(film.index);
    this.giants.update(dt, film.at);
    this.words.places.forEach((p, i) => { if (p.grow > 0.9) this.giants.wake(i - 1, 0.72); }); // its chapter is being told
    this.words.update(dt, film.at, smooth(0.62, 0.95, film.opening));
    spark.update(dt, this.aim(), this.playing && this.dawn > 0.35);
    if (this.cold > 0.05 && this.egrets.state === 'stand') this.egrets.scare(); // they leave before the ice comes
    this.egrets.update(dt, spark, film.at, this.playing && this.dawn > 0.6 && this.cold < 0.02);
    // The lens follows the light, softly, like a focus puller.
    const wanted = spark.quiet < 6 ? THREE.MathUtils.clamp(spark.at.distanceTo(film.eye), film.words * 0.9, film.subject * 1.2) : film.words;
    this.focus = (this.focus || film.subject) + (wanted - (this.focus || film.subject)) * (1 - Math.exp(-dt * 1.8));
    if (dt) { this.fall(dt); this.butterflies.update(dt, spark, STOPS[film.index].perch, air.uWaves.value, this.cold > 0.04); }
    this.dust.flush();
    this.snow.update(dt, smooth(0.25, 1, this.cold), 0.55 + 0.35 * this.cold, film.eye, film.line, this.shutter);
    air.uCalls.value = air.uWaves.value.some((w) => this.time - w.w < 9) ? 1 : 0;
    // Everything that may change the size of the canvas comes before the drawing, never after it: a new size empties it.
    this.governor.hurry(film.lift > 0);
    this.governor.read();
    if (this.governor.timer || (this.dawn > 0.99 && film.still)) this.governor.update(raw);
    this.governor.begin();
    this.draw();
    this.governor.end();
  }
}
