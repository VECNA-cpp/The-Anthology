import * as THREE from 'three';

// The places of the story, in the order the visitor passes them. Metres, z up; `focus` is how far away the subject is.
// `dry`: no water in sight from there, so nothing has to be reflected. `perch`: where the butterflies sit.
export const STOPS = [
  { eye: [-0.6, -7.4, 1.15], aim: [0.95, 6.6, 3.0], fov: 40, focus: 11.5, read: 7.4, drift: [0.10, 0.75, 0.04], open: 0.22, perch: 0 },
  { eye: [-1.3, -2.2, 0.42], aim: [0.6, 2.6, 0.75], fov: 42, focus: 4.1, read: 2.75, drift: [0.30, 0.25, 0.03], open: 0.22, perch: 1 },
  { eye: [4.9, -1.0, 0.95], aim: [2.6, 3.6, 1.0], fov: 42, focus: 4.0, read: 2.5, drift: [-0.30, 0.18, 0.05], open: 0.22, dry: true, perch: 3 },
  { eye: [1.9, -0.6, 1.25], aim: [3.6, 3.6, 1.7], fov: 42, focus: 3.6, read: 2.4, drift: [0.20, 0.20, 0.08], open: 0.22, dry: true, perch: 2 },
  { eye: [-1.9, -2.2, 1.0], aim: [1.7, 6.2, 7.5], fov: 52, focus: 10.5, read: 4.6, drift: [0.25, 0.35, 0.20], open: 0.18, dry: true, perch: 4 },
  { eye: [-3.4, -1.2, 0.75], aim: [-1.4, 3.4, 0.8], fov: 42, focus: 4.0, read: 2.35, drift: [0.30, 0.12, 0.04], open: 0.22, perch: 5 },
  { eye: [0.7, -7.9, 1.75], aim: [0.55, 6.6, 3.1], fov: 43, focus: 11.5, read: 7.4, drift: [-0.25, -0.35, 0.25], open: 0.18, perch: 0 },
];
export const LAST = STOPS.length - 1;
/** After the last word: the camera moves closer while everything freezes. */
const WINTER = { eye: [0.62, -7.75, 2.0], aim: [0.62, 6.6, 3.65], fov: 44, focus: 9.5, read: 6.5, drift: [0.05, 0.10, 0.10], open: 0.16 };
export const END = LAST + 1;
const LEAVE = 0.14, ARRIVE = 0.86; // between these two parts of every chapter the camera is on its way

const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const V = (a = [0, 0, 0]) => new THREE.Vector3(...a);
const STEP = 1 / 48, WIDE = 0.62, HIGH = 0.24, FREE = 0.42; // how finely the way is checked, how far the cursor may lean, how much air there has to be

/** A camera on a crane. The whole way is planned before the film starts, so while it plays nothing ever has to dodge. */
export class Film {
  constructor(camera, solidAt) {
    this.camera = camera;
    this.solidAt = solidAt;
    this.stops = [...STOPS, WINTER].map((s) => ({ ...s, eye: V(s.eye), to: V(s.aim).sub(V(s.eye)).normalize(), drift: V(s.drift) }));
    this.around = this.stops.slice(0, -1).map((s, i) => { const b = this.stops[i + 1]; return this.way(s.eye.clone().add(s.drift), b.eye, Math.min(0.9, s.eye.distanceTo(b.eye) * 0.13)); });
    this.eye = V(); this.look = V(); this.right = V(); this.up = V(); this.line = V([0, 1, 0]); this.base = V();
    this.sway = { x: 0, y: 0, vx: 0, vy: 0 };
    this.at = 0; // where in the story: 2.5 is half way between the third place and the fourth
    this.speed = 0;
    this.time = 0;
    this.opening = 1;
    this.lift = 0; // 0: in the forest, 1: far above it, in the snow cloud
    this.plan();
    this.update(0, this.sway);
  }

  /** The opening: low over the spring, then up and back until the whole tree stands there. */
  start() { this.opening = 0; this.at = this.speed = 0; }

  /** Looks ahead before flying: a little over it, or around it, whichever first keeps clear of wood and stone. */
  way(a, b, arc) {
    const aside = V([b.y - a.y, a.x - b.x, 0]).normalize(), best = V([0, 0, arc]), bend = V(), p = V();
    let most = -9;
    for (const side of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, 3.2, -3.2]) for (const up of [arc, arc + 0.7, arc + 1.5]) {
      bend.copy(aside).multiplyScalar(side).setZ(up);
      let gap = 9;
      for (let i = 1; i < 40 && gap > most; i++) { const k = i / 40; gap = Math.min(gap, this.solidAt(p.lerpVectors(a, b, k).addScaledVector(bend, Math.sin(Math.PI * k)))); }
      if (gap > most) { most = gap; best.copy(bend); }
      if (most > 0.75) return best;
    }
    return best;
  }

  /** Where the camera stands and looks at any moment of the story, forwards or backwards. */
  place(at) {
    const i = Math.min(END - 1, Math.max(0, Math.floor(at))), t = at - i, a = this.stops[i], b = this.stops[i + 1];
    const k = i === LAST ? smoother(clamp(t)) : smoother(clamp((t - LEAVE) / (ARRIVE - LEAVE))), here = smoother(clamp(t / 0.5 + 0.28)), there = smoother(clamp((t - 1) / 0.5 + 0.28));
    this.base.copy(a.eye).addScaledVector(a.drift, here).lerp(next.copy(b.eye).addScaledVector(b.drift, there), k).addScaledVector(this.around[i], Math.sin(Math.PI * k));
    this.line.lerpVectors(a.to, b.to, k).normalize();
    this.fov = a.fov + (b.fov - a.fov) * k;
    this.open = a.open + (b.open - a.open) * k;
    this.subject = a.focus + (b.focus - a.focus) * k;
    this.words = a.read + (b.read - a.read) * k; // where the words hang: the lens rests on them
  }

  axes() {
    this.right.set(this.line.y, -this.line.x, 0).normalize();
    this.up.crossVectors(this.right, this.line).normalize();
  }

  /** Walks the whole way once in advance: where it is narrow, the path moves aside a little and the cursor may lean less. */
  plan() {
    const n = Math.round(END / STEP) + 1, shift = Array.from({ length: n }, () => V()), room = new Float32Array(n).fill(1), p = V(), s = V();
    for (let i = 0; i < n; i++) {
      this.place(i * STEP);
      p.copy(this.base);
      for (let k = 0; k < 12; k++) { const gap = FREE + 0.16 - this.solidAt(p); if (gap <= 0) break; p.addScaledVector(slope(this.solidAt, p, s), Math.min(gap, 0.08)); }
      shift[i].copy(p).sub(this.base);
    }
    soften(shift, 9);
    for (let i = 0; i < n; i++) {
      this.place(i * STEP);
      this.axes();
      const reach = this.reach();
      for (let k = 1; k > 0.1; k -= 0.06) {
        let free = true;
        for (let c = 0; c < 8 && free; c++) { p.copy(this.base).add(shift[i]).addScaledVector(this.right, (WIDE * reach * k + 0.06) * Math.cos(c * 0.7854)).addScaledVector(this.up, (HIGH * reach * k + 0.03) * Math.sin(c * 0.7854)); free = this.solidAt(p) > FREE * 0.8 && p.z > 0.2; }
        room[i] = k;
        if (free) break;
      }
    }
    const low = room.map((_, i) => { let m = 1; for (let k = -8; k <= 8; k++) m = Math.min(m, room[clamp(i + k, 0, n - 1)]); return m; });
    const wide = Array.from(low, (x) => V([x, 0, 0]));
    soften(wide, 7);
    this.shift = shift;
    this.room = wide;
  }

  reach() { return Math.min(1, this.subject / 5); }

  /** Reads the plan between its points without corners. */
  read(list, at, out) {
    const x = clamp(at / STEP, 0, list.length - 1.001), i = Math.floor(x), f = x - i, w = [(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, f ** 3 / 6];
    out.set(0, 0, 0);
    for (let k = 0; k < 4; k++) out.addScaledVector(list[clamp(i + k - 1, 0, list.length - 1)], w[k]);
    return out;
  }

  get index() { return clamp(Math.round(this.at), 0, LAST); }
  /** No water in sight. On the way, both ends have to be dry. */
  get dry() { const i = this.index, near = Math.abs(this.at - i) <= LEAVE; return this.lift > 0.15 || this.opening >= 1 && !!STOPS[i].dry && (near || !!STOPS[clamp(this.at > i ? i + 1 : i - 1, 0, LAST)].dry); }
  get still() { return this.opening >= 1 && Math.abs(this.speed) < 0.012 && (Math.abs(this.at - this.index) < 0.1 || this.at > END - 0.1); }

  /** `goal`: where the story wants to be. The camera follows like something heavy: it neither starts nor stops at once. */
  update(dt, pointer, goal = this.at) {
    const c = this.camera, w = this.sway;
    this.time += dt;
    if (dt) {
      const calm = 0.62, o = 2 / calm, x = o * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x ** 3), gap = this.at - goal, most = 0.33 * Math.min(1.7, Math.max(1, Math.abs(gap))), far = clamp(gap, -most, most), aim = this.at - far, pull = (this.speed + o * far) * dt;
      this.speed = (this.speed - o * pull) * e;
      this.at = clamp(aim + (far + pull) * e, 0, END);
      this.opening = Math.min(1, this.opening + dt / 7.5);
      const s = 3.4; // the cursor pulls on a soft spring: no jerk, even when it jumps
      for (let left = dt; left > 1e-5; left -= 0.017) { const h = Math.min(left, 0.017); w.vx += (s * s * (pointer.x - w.x) - 2 * s * w.vx) * h; w.x += w.vx * h; w.vy += (s * s * (pointer.y - w.y) - 2 * s * w.vy) * h; w.y += w.vy * h; }
    }
    this.place(this.at);
    if (this.opening < 1) { // from the water up to the tree
      const k = smoother(this.opening);
      this.base.lerpVectors(FIRST.eye, next.copy(this.base), k).addScaledVector(RISE, Math.sin(Math.PI * k));
      this.line.lerpVectors(FIRST.to, next.copy(this.line), k).normalize();
      this.fov = FIRST.fov + (this.fov - FIRST.fov) * k;
      this.subject = FIRST.focus + (this.subject - FIRST.focus) * k;
    } else this.base.add(this.read(this.shift, this.at, next));
    if (this.lift > 0) {
      const q = this.lift, go = q * q * (0.35 + 0.65 * q);
      this.base.addScaledVector(CLIMB, go).add(next.set(Math.sin(q * 2.6) * 0.5, -0.5 * Math.sin(Math.PI * Math.min(1, q * 1.6)), 0));
      this.line.lerp(RISE_TO, smoother(clamp(q * 1.45)) * 0.94).normalize();
      this.fov += 13 * smoother(clamp(q * 1.2));
      this.open *= 1 - 0.8 * clamp(q * 3);
    }
    this.axes();
    const { base, line, right, up, subject } = this, reach = this.reach() * this.read(this.room, this.at, next).x, t = this.time;
    const x = w.x * WIDE * reach + Math.sin(t * 0.23) * 0.045 + Math.sin(t * 0.61) * 0.010, y = w.y * HIGH * reach + Math.sin(t * 0.31) * 0.020 + Math.sin(t * 0.83) * 0.005;
    this.eye.copy(base).addScaledVector(right, x).addScaledVector(up, y);
    target.copy(base).addScaledVector(line, subject * 0.9).addScaledVector(right, w.x * 0.04 * subject).addScaledVector(up, w.y * 0.02 * subject);
    c.position.copy(this.eye);
    c.up.set(Math.sin(t * 0.19) * 0.004, 0, 1);
    c.lookAt(target);
    const tan = Math.tan((this.fov * Math.PI) / 360), wide = this.fov / 42;
    c.fov = (Math.atan(c.aspect > 1.75 ? Math.min(tan, 0.80 / c.aspect * wide) : Math.min(0.80, tan * 1.75 / c.aspect)) * 360) / Math.PI; // the words always fit, whatever shape the window has
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }
}
// Out of the frozen forest: along the trunk, up through the crown, into the white.
const RISE_TO = V([0.10, 0.42, 0.90]).normalize(), CLIMB = V([0.0, 2.6, 17]);
const FIRST = { eye: V([0.05, -2.9, 0.36]), to: V([0.10, 0.93, 0.36]).normalize(), fov: 46, focus: 4 }, RISE = V([0, 0, 0.35]);
const next = V(), target = V(), probe = V();

/** Rounds off a list of vectors, several times over, which leaves no corner anywhere. */
function soften(list, times) {
  const n = list.length, old = list.map((v) => v.clone());
  for (let k = 0; k < times; k++) {
    list.forEach((v, i) => old[i].copy(v));
    list.forEach((v, i) => v.copy(old[i]).multiplyScalar(2).add(old[Math.max(0, i - 1)]).add(old[Math.min(n - 1, i + 1)]).multiplyScalar(0.25));
  }
}

export function slope(solidAt, p, out) {
  const e = 0.12, d = (x, y, z) => solidAt(probe.set(p.x + x, p.y + y, p.z + z));
  return out.set(d(e, 0, 0) - d(-e, 0, 0), d(0, e, 0) - d(0, -e, 0), d(0, 0, e) - d(0, 0, -e)).normalize();
}
