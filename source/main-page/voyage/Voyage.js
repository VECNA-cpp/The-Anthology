import { Stage } from './Stage.js';
import { VoyageSound } from './VoyageSound.js';
import { snowfall } from './journeys.js';

/** Carries the visitor from the jungle to Snow and back; between Snow and the ocean there is only One Drop (DropStory.js). Whoever scrolls on goes faster, whoever scrolls back returns. */
const FLIGHT = [0.62, 0.72]; // how sharp Snow and Ocean are while something flies

export class Voyage {
  /** `on`: { show(index), wake(index, awake), enter(index), arrive(index) } */
  constructor(canvas, worlds, on) {
    this.canvas = canvas;
    this.worlds = worlds;
    this.on = on;
    this.stage = new Stage(canvas);
    this.sound = new VoyageSound();
    this.flying = false;
    this.story = 0; // frost on the lens while the forest freezes
    this.place = 0; // the world one is in
    this.time = 0;
    this.awake = [];
    this.tick = this.tick.bind(this);
    addEventListener('resize', () => { this.stage.resize(); if (!this.flying) this.lens(); });
    this.loading = this.stage.load().catch((e) => console.error(e));
    this.canvas.style.visibility = 'hidden';
  }

  win(i) { return this.worlds[i] && this.worlds[i].contentWindow; }

  /** Behind the loading screen: every picture is drawn once. */
  async warm() {
    await this.loading;
    this.stage.warm([0.2, 0.45, 0.6].map((p) => snowfall.scene(p, 1, 0.003, 0.4)));
    if (this.place === 0 && !this.flying) this.detail(...FLIGHT);
  }

  /** How far the frost has grown over the lens in the forest's last chapter. */
  frost(value) {
    if (value === this.story) return;
    if (!this.flying && this.place === 0) this.sound.freeze(value - this.story);
    this.story = value;
    if (!this.flying) this.lens();
  }

  /** Between journeys the glass is clear, except for the frost in the forest. */
  lens() {
    const seen = this.place === 0 && this.story > 0;
    if (seen) this.stage.draw({ time: 1, frost: this.story, veil: 0, moved: [0, 0, 0] }); else this.stage.clear();
    this.canvas.style.visibility = seen ? 'visible' : 'hidden';
  }

  /** Between the worlds 0 (jungle) and 1 (Snow). */
  go(from, to) {
    if (this.flying || from === to || from + to !== 1) return false;
    clearTimeout(this.later);
    if (!this.stage.ready) { // no graphics for the journey: simply step across
      this.from = this.shown = from; this.to = to; this.entered = false;
      this.awake = this.worlds.map((_, i) => i === from);
      this.land(to);
      return true;
    }
    this.length = snowfall.seconds;
    this.from = from; this.to = to;
    this.at = 0; this.way = 1; this.speed = 0; this.boost = 1; this.back = 0;
    this.flying = true;
    this.entered = false;
    this.shown = from;
    this.awake = this.worlds.map((_, i) => i === from);
    this.last = 0;
    this.canvas.style.visibility = 'visible';
    this.hands(false);
    this.detail(...FLIGHT);
    this.dress(true);
    this.sound.start();
    requestAnimationFrame(this.tick);
    return true;
  }

  /** The visitor scrolls while in flight: `delta` > 0 is onwards. */
  push(delta) {
    if (!this.flying) return;
    const on = Math.sign(delta) === (this.to > this.from ? 1 : -1) ? 1 : -1;
    if (on === this.way) { this.back = 0; this.boost = Math.min(1.75, this.boost + Math.min(0.10, Math.abs(delta) / 1000)); return; }
    this.back += Math.abs(delta);
    if (this.back > 240) { this.back = 0; this.way = on; this.speed *= 0.2; }
  }

  /** In flight nobody can touch the worlds: the wheel belongs to the journey. */
  hands(free) { for (const f of this.worlds) f.style.pointerEvents = free ? '' : 'none'; }

  /** Two pictures at once are a lot of work: in flight Snow and Ocean draw fewer dots, and they already sleep that way,
   *  so that taking off does not have to change them. The forest does so by itself. */
  detail(...k) { for (const i of [1, 2]) { const w = this.win(i), d = k[i - 1]; if (d && w && w._detail && w._dots !== d) w._detail((w._dots = d)); } }

  /** In flight the worlds show no writing: only the picture counts. */
  dress(on) {
    for (const f of this.worlds) {
      const d = f.contentDocument;
      if (!d || !d.head) continue;
      if (!d.getElementById('voyage-style')) { const s = d.createElement('style'); s.id = 'voyage-style'; s.textContent = '.voyaging .ice-text-panel, .voyaging #iceTextLeft, .voyaging #iceTextRight, .voyaging #hoverHud, .voyaging #skillHud, .voyaging #heroTitleContainer, .voyaging #scrollPrompt, .voyaging .jungle-whisper, .voyaging .jungle-marks, .voyaging #ui-overlay, .voyaging #masterLoader { opacity: 0 !important; transition: opacity 0.35s ease !important; pointer-events: none !important; } .voyaging #canvas-container { opacity: 1 !important; transition: none !important; } .dropping #depthGauge, .dropping #audioToggleBtn { opacity: 0 !important; pointer-events: none !important; } .dropping #heroTitleContainer { opacity: 0.004 !important; }'; d.head.appendChild(s); }
      d.documentElement.classList.toggle('voyaging', on);
    }
  }

  tick(now) {
    if (!this.flying) return;
    const raw = this.last ? (now - this.last) / 1000 : 0.016, dt = Math.min(raw, 0.036); // after a late picture the film goes on where it was, it does not jump
    this.last = now;
    this.time += dt;
    this.speed += (this.boost - this.speed) * (1 - Math.exp(-dt * 3.2));
    this.boost += (1 - this.boost) * (1 - Math.exp(-dt * 0.9));
    this.at += this.way * this.speed * dt;
    if (this.still !== undefined) this.at = this.still * this.length; // for photographs
    if (this.at >= this.length || this.at <= 0) return this.land(this.at > 0 ? this.to : this.from);
    const k = this.at / this.length, up = this.from === 0;
    this.apply(up ? k : 1 - k, ((up ? 1 : -1) / this.length) * this.way * this.speed);
    requestAnimationFrame(this.tick);
  }

  apply(p, rate) {
    this.p = p;
    const j = snowfall, world = j.world(p);
    this.worlds.forEach((_, i) => { const a = j.awake(i, p) || world === i; if (a !== !!this.awake[i]) { this.awake[i] = a; this.on.wake(i, a); } });
    if (world !== this.shown) { // unseen, behind the thickest cloud
      this.shown = world;
      this.on.show(world);
    }
    const target = this.way > 0 ? this.to : this.from;
    if (target === 1 && this.awake[1] && !this.entered && target === this.to) { this.entered = true; this.on.enter(target); }
    this.on.progress(this.from, this.to, this.at / this.length);
    this.jungle(j.jungle(p)); this.snow(j.snow(p));
    this.stage.draw(j.scene(p, this.time, rate * 0.0105, this.story));
    this.sound.update(p, rate);
  }

  land(index) {
    this.flying = false;
    this.at = 0;
    if (this.shown !== index) { this.shown = index; this.on.show(index); }
    this.worlds.forEach((_, i) => { const a = i === index; if (a !== !!this.awake[i]) this.on.wake(i, a); this.awake[i] = a; });
    if (index === this.to && !this.entered) this.on.enter(index);
    this.on.progress(this.from, this.to, index === this.to ? 1 : 0);
    this.jungle(0); this.snow();
    this.place = index;
    this.lens();
    this.dress(false);
    this.hands(true);
    this.detail(index === 1 ? 1 : FLIGHT[0], FLIGHT[1]);
    this.sound.stop();
    this.on.arrive(index);
  }

  /** Both worlds draw as in flight, though this journey does not fly. */
  lighter() { clearTimeout(this.later); this.detail(...FLIGHT); }

  /** One has come to a world without this journey (One Drop): everything stands as if it had landed there. */
  moved(index) {
    this.place = this.shown = index;
    this.awake = this.worlds.map((_, i) => i === index);
    this.lens();
    this.detail(index === 1 && 1, index === 2 && 1);
    clearTimeout(this.later); // the world that has gone to sleep is made smaller when the title stands: it costs a moment
    this.later = setTimeout(() => { if (!this.flying && this.place === index) this.detail(index === 1 ? 1 : FLIGHT[0], index === 2 ? 1 : FLIGHT[1]); }, 2600);
  }

  // ── the cameras of the two worlds ─────────────────────────────────────────
  jungle(lift) { const w = this.win(0); if (w && w.jungle && w.jungle.film) w.jungle.film.lift = lift; }

  /** `coming`: 0..1 out of the falling snow, down to the place where one stands; nothing: Snow holds its own camera. */
  snow(coming = 1) {
    const w = this.win(1);
    if (!w) return;
    if (coming >= 1) { w._flight = null; return; }
    w._flight = (camera, eye, look) => {
      const k = 1 - (1 - coming) ** 3.2, h = 1 - k;
      camera.position.set(eye.x - 1.6 * h, eye.y + 7.2 * h, eye.z + 6.5 * h);
      aim.x = look.x - 0.2 * h; aim.y = look.y + 4.4 * h; aim.z = look.z;
      camera.lookAt(aim.x, aim.y, aim.z);
      camera.rotateZ(0.05 * Math.sin(coming * 3.1) * h);
    };
  }
}
const aim = {};
