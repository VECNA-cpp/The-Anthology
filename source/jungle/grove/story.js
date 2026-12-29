import { END, LAST } from './film.js';

const NOTCH = 1 / 1150; // how far one step of the wheel leads into the story
const BEYOND = 160; // how much further one has to scroll at the end before the water carries you off

/** The visitor turns the pages: wheel, keys or a finger decide where in the story the film wants to be. */
export class Story {
  constructor() {
    this.goal = 0;
    this.quiet = 0; // seconds since the last scroll
    this.way = 1;
    this.over = 0;
    this.led = false; // has anybody scrolled yet? Until then the forest shows the way by itself
    this.idle = 0;
    this.active = false;
  }

  /** True if the story used it, false if this was one step past its end. */
  scroll(delta) {
    if (!this.active) return true;
    this.idle = 0;
    this.led = true;
    this.quiet = 0;
    if (Math.sign(delta) !== this.way) this.over = 0;
    this.way = Math.sign(delta) || 1;
    const to = this.goal + Math.max(-260, Math.min(260, delta)) * NOTCH;
    this.goal = Math.min(END, Math.max(0, to));
    if (to <= END) { this.over = 0; return true; }
    this.over += delta;
    return this.over < BEYOND;
  }

  /** One whole chapter on or back. */
  step(way) {
    if (!this.active) return true;
    this.idle = 0;
    this.led = true;
    const from = Math.round(this.goal);
    if (way > 0 && from >= END) return false;
    this.go(from + way);
    return true;
  }

  go(index) { this.goal = Math.min(END, Math.max(0, index)); this.quiet = 9; this.idle = 0; }

  /** Somebody is playing with the forest: do not carry them off. */
  stay() { this.idle = 0; }

  update(dt, still) {
    this.quiet += dt;
    // Nobody is left standing between two places: the current gently takes them to the next one.
    if (this.quiet > 0.45) {
      const part = this.goal - Math.floor(this.goal), on = this.way > 0 ? part > 0.22 : part > 0.78, rest = Math.floor(this.goal) + (on ? 1 : 0);
      this.goal += (rest - this.goal) * (1 - Math.exp(-dt * 2.4));
      if (Math.abs(rest - this.goal) < 0.002) this.goal = rest;
    }
    if (!still) return;
    this.idle += dt;
    if (!this.led && this.idle > 11 && this.goal < LAST) { this.idle = 0; this.way = 1; this.go(Math.round(this.goal) + 1); }
  }
}
