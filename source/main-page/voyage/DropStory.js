import { e, LAST, LENGTH, SEEN, toF, toS } from './dropWay.js';

/** One Drop, told by scrolling: the wheel says how far, the picture follows softly. Whoever stops scrolling stops it,
 *  whoever scrolls back turns it back, up to the two lines (BREAKS, OPENS): between them it goes on by itself, as a falling
 *  drop does, and scrolling only makes it faster or turns it round. So nobody can get stuck halfway. The first half is played by Snow (Snow-Biome/scripts/OneDrop.js), the second by the
 *  Ocean (OCEAN-BIOME/scenes/SeaDrop.js); while the drop fills the whole picture, one page melts into the other.
 *  It is the one and only way between the two. */
const PER_TURN = 0.062; // moments per dot of scrolling: one turn of the wheel is about six of 470
const FASTEST = 46; // moments per second, however wildly one scrolls
const BY_ITSELF = 40; // the same if one has clicked on the other world and only watches
const UNTIL_READY = toS(28); // the cubes have to stand in their places before one may come close
const TOUCH = toS(40); // whoever stops before the ice melts has only touched the wheel, and is brought back
const BREAKS = toS(147); // the first line, coming from Snow: the neck of the drop gives way
const OPENS = toS(343); // the second line, coming from the ocean: whoever stops before it stays in the ocean
const TURN = 180; // so much scrolling against the way turns it round, a single turn of the wheel does not
const SEA_WAKES = 176, SNOW_SLEEPS = 190, SEA_SPEAKS = 344; // moments of the film (f)

export class DropStory {
  /** `worlds`: the pages; `on`: { start(from), progress(0..1), dress(true|false), wake(index, awake), show(index), enter(index), arrive(index) } */
  constructor(worlds, on) {
    this.worlds = worlds;
    this.on = on;
    this.s = this.goal = this.speed = 0;
    this.place = 1; // the world one rests in, 0 on the way
    this.way = 1; // where it goes by itself: 1 to the ocean, -1 to Snow
    this.boost = this.against = 0; // how much one scrolls along with it, or against it
    this.awake = {};
    this.tick = this.tick.bind(this);
  }

  part(i) { const w = this.worlds[i] && this.worlds[i].contentWindow; return w && w._drop; }
  get ready() { const a = this.part(1), b = this.part(2); return !!(a && a.ready && b && b.ready && (this.place !== 2 || b.atRest())); } // who has dived comes up first (surfaceFirst in main.js)
  get busy() { return this.place === 0; }

  /** One is in world 1 or 2, brought there by somebody else. */
  rest(index) { if (!this.busy && (index === 1 || index === 2)) { this.place = index; this.s = this.goal = index === 1 ? 0 : LENGTH; this.speed = 0; } }

  /** True if the scrolling belongs to this story, false if the visitor wants to leave for another world. */
  scroll(delta) {
    const now = performance.now();
    if (!this.ready) return false;
    if ((this.place === 1 && delta <= 0) || (this.place === 2 && delta >= 0)) return false;
    if (this.after) return true; // already on the way to another world
    const turn = Math.max(-260, Math.min(260, delta));
    if (this.auto) {
      if (Math.sign(turn) === this.way) { this.against = 0; this.boost = Math.min(0.5, this.boost + Math.abs(turn) / 1600); return true; }
      if ((this.against += Math.abs(turn)) < TURN) return true;
      if (this.between) { this.travel(this.way > 0 ? 1 : 2); return true; }
      this.auto = false; this.goal = this.s;
    }
    this.goal = Math.max(0, Math.min(LENGTH, this.goal + turn * PER_TURN));
    this.touched = now;
    this.start();
    return true;
  }

  /** By itself to world 1 or 2, and then perhaps on to another one. */
  travel(index, after) {
    if (!this.busy && !this.ready) return this.across(index, after);
    this.after = after; this.auto = true; this.way = index === 1 ? -1 : 1; this.boost = this.against = 0; this.goal = index === 1 ? 0 : LENGTH; this.start();
  }

  /** Only if the drop's pictures never arrived (a broken connection): one simply stands in the other world. */
  across(index, after) {
    const other = 3 - index;
    this.on.start(other); this.on.wake(index, true); this.on.show(index); this.on.wake(other, false); this.place = index; this.s = this.goal = index === 1 ? 0 : LENGTH;
    this.on.enter(index); this.on.progress(index - 1); this.on.arrive(index);
    if (after) after();
  }

  get between() { return this.s > BREAKS && this.s < OPENS; }

  start() {
    if (this.busy) return;
    this.from = this.place; this.place = 0; this.last = 0; this.speed = 0; this.spoken = this.from === 2;
    this.awake = { 1: this.from === 1, 2: this.from === 2 }; this.shown = this.from;
    this.on.start(this.from);
    requestAnimationFrame(this.tick);
  }

  tick(now) {
    if (!this.busy) return;
    const dt = this.last ? Math.min(0.036, (now - this.last) / 1000) : 0.016; // after a late picture the film goes on where it was
    this.last = now;
    if (!this.auto && now - this.touched > 900) { if (this.goal < TOUCH) this.goal = 0; else if (this.goal > OPENS) this.goal = LENGTH; }
    this.boost *= Math.exp(-dt * 0.9);
    const snow = this.part(1), goal = snow.settled || this.s > UNTIL_READY + 1 ? this.goal : Math.min(this.goal, UNTIL_READY), hurry = this.auto && this.after, top = hurry ? 150 : this.auto ? BY_ITSELF * (1 + this.boost) : FASTEST;
    // a soft spring without overshoot: starts gently, arrives gently
    const w = hurry ? 7 : this.auto ? 2.6 : 4.6, x = this.s - goal, k = Math.exp(-w * dt), t = (this.speed + w * x) * dt, was = this.speed;
    let next = goal + (x + t) * k; this.speed = (this.speed - w * t) * k;
    const most = Math.min(top, Math.abs(was) + (this.auto ? 45 : 260) * dt); if (Math.abs(this.speed) > most || Math.abs(next - this.s) > most * dt) { const way = Math.sign(next - this.s); next = this.s + way * Math.min(Math.abs(next - this.s), most * dt); this.speed = way * Math.min(Math.abs(this.speed), most); }
    if (this.auto && !hurry && goal === LENGTH && was >= 0) { this.speed = most; next = this.s + most * dt; } // the way itself comes to rest at its end, braking twice made it creep
    if (this.auto && (goal - this.s) * was < 0 && Math.abs(was) > 0.5) { this.speed = was - Math.sign(was) * Math.min(Math.abs(was), 150 * dt); next = this.s + this.speed * dt; } // turned round: first it slows down
    this.s = Math.max(0, Math.min(LENGTH, next)); if (this.s === LENGTH && goal === LENGTH) this.speed = 0;
    if (!this.auto && this.between && this.still === undefined) this.travel(this.speed < 0 ? 1 : 2);
    if (Math.abs(goal - this.s) < 0.03 && Math.abs(this.speed) < 0.08) { this.s = goal; this.speed = 0; }
    const f = this.still === undefined ? toF(this.s) : this.still; // still: for photographs
    this.play(f); this.on.progress(this.s / LENGTH);
    if (this.still === undefined && this.speed === 0 && (this.s === 0 || this.s === LENGTH) && this.goal === this.s) return this.arrive(this.s === 0 ? 1 : 2);
    requestAnimationFrame(this.tick);
  }

  /** Both pages in the state of moment f. */
  play(f) {
    const wake = (i, a) => { if (!!this.awake[i] !== a) { this.awake[i] = a; this.on.wake(i, a); } }, snow = this.part(1), sea = this.part(2), over = e(SEEN[0], SEEN[1], f), style = this.worlds[2].style;
    wake(1, f < SNOW_SLEEPS); wake(2, f > SEA_WAKES);
    if (this.awake[1]) snow.at(f > 0 ? f : null);
    sea.at(f > SEA_WAKES && f < LAST ? f : null);
    const shown = over < 1 ? 1 : 2; if (shown !== this.shown) { this.shown = shown; this.on.show(shown); }
    style.visibility = over > 0 && over < 1 ? 'visible' : ''; style.opacity = over > 0 && over < 1 ? over.toFixed(3) : '';
    const speaks = f > SEA_SPEAKS; if (speaks && !this.spoken) { this.spoken = true; this.on.enter(2); } if (!speaks) this.spoken = false; this.on.dress(f > 0.6 && !speaks);
  }

  arrive(index) {
    const go = this.after; this.place = index; this.after = null; this.auto = false;
    this.play(index === 1 ? 0 : LAST); this.on.dress(false); this.on.wake(index === 1 ? 2 : 1, false); if (index === 1) this.on.enter(1); this.on.arrive(index);
    if (index === 2) { this.part(1).at(null); const w = this.worlds[2].contentWindow; w._calmUntil = w.performance.now() + 600; }
    if (go) go();
  }
}
