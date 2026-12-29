// The five projects of the reef. Each is a treasure: a giant shell on a small reef of its own opens when somebody swims up to
// it. Inside, on dark pearl, is written what the project is; the treasure itself floats out and stays beside it.
import * as THREE from 'three';
import { projects } from './projects.js';
import { sea } from './water.js';
import { layPage, typefaces } from './page.js';
import { makeShell } from './shell.js';
import { layLeaf } from './leaf.js';
import { compose, grown, ungrown, STAND } from './layout.js';
import { makePebbles } from './pebbles.js';
import { makeReef } from './reef.js';
import { makeTitle } from './letters.js';
import { makeHelix } from './helix.js';
import { makeSingularity } from './singularity.js';
import { makeGhost } from './ghost.js';
import { makePrism } from './prism.js';
import { makeSwarm } from './swarm.js';

const RELICS = [makeHelix, makeSingularity, makeGhost, makePrism, makeSwarm];
const SKINS = [[.85, 1.12, 1.05], [1.05, .85, 1.25], [.95, 1.05, 1.15], [1.2, .92, 1.1], [1.2, 1.05, .75]]; // each shell has its own shade of pearl
const GLASS = [[.10, .85, .72], [1, .50, .16], [.16, .95, .62], [.62, .50, 1], [.12, .72, .95]]; // and its own sea glass
const LID = 2.06; // how wide the lid opens
const SEEN = 34; // metres of water after which nothing can be seen any more

const { clamp, smoothstep, lerp } = THREE.MathUtils;
const soft = (dt, speed) => 1 - Math.exp(-dt * speed);
/** Swings a little past its goal and comes back, like anything heavy under water. */
const swing = (t) => { const k = clamp(t, 0, 1); return 1 - (1 - k) ** 3 * Math.cos(k * 4.2); };

export class Treasures {
  constructor({ scene, camera, paths, textures, models, globals }) {
    Object.assign(this, { scene, camera, paths, globals, textures, reefModels: models, long: paths.cam.getLength() });
    sea.uCaustics.value = textures.caustics;
    sea.uNoise.value = textures.gradientNoise;
    sea.uGrain.value = textures.rock;
    this.models = {};
    for (const file of [models.shell, models.titles, models.nautilus]) file.scene.traverse((o) => { if (o.isMesh) this.models[o.name] = o.geometry; });
    this.floor = this.feel(this.models.back);
    this.mouse = new THREE.Vector2();
    this.tilt = new THREE.Vector2(); // how the phone is held, or where the mouse is
    this.look = new THREE.Vector2(); // the mouse, followed gently
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane();
    this.spot = new THREE.Vector3();
    this.lamp = 0;
    this.calm = 0; // how much of the picture belongs to reading
    this.hand = false;
    this.place = { to: new THREE.Matrix4(), much: 0, wide: 2.1, tall: 1.4 };
    this.room = null; // where fish have to make room
    this.sites = projects.map((project, i) => this.build(project, i));
    this.arrange(window.innerWidth, window.innerHeight);
    this.write();
  }

  /** How deep the hollow of the shell is at any spot. */
  feel(geometry) {
    const p = geometry.attributes.position, side = geometry.attributes.uv1, inside = [];
    for (let i = 0; i < p.count; i++) if (side.getX(i) > .9) inside.push([p.getX(i), p.getY(i), p.getZ(i)]);
    return (x, y) => {
      let sum = 0, all = 0;
      for (const q of inside) {
        const d = (q[0] - x) ** 2 + (q[1] - y) ** 2;
        if (d < .012) { const w = 1 / (d + 1e-5); sum += q[2] * w; all += w; }
      }
      return all ? sum / all : -.24;
    };
  }

  build(project, i) {
    const eye = this.paths.cam.getPointAt(project.progress), ahead = this.paths.tgt.getPointAt(project.progress).clone().sub(eye).normalize();
    const side = i % 2 ? -1 : 1, root = new THREE.Group(); // the shell stands on the left, at the next project on the right
    root.userData.asleep = true; // far away it is not drawn, but it has to be there when everything is rehearsed
    this.scene.add(root);
    const site = { uGlow: { value: 0 }, uGlowAt: { value: new THREE.Vector3() }, uGlowColor: { value: new THREE.Color(.2, .5, .6) } };
    const page = { tags: project.tags, rows: project.highlights };
    const own = { uPage: { value: null }, uSheet: { value: new THREE.Vector4(-.9, .02, 1.8, 1.575) }, uHalo: { value: 4.6 }, uFoot: { value: 0 }, uInk: { value: .9 }, uSpread: { value: new THREE.Vector4() }, uGrow: { value: new THREE.Vector2(1, 0) }, uGrain: sea.uGrain, uRow: { value: new THREE.Vector4() }, uSkin: { value: new THREE.Vector3(...SKINS[i]) }, uRead: { value: 1 }, uFlash: { value: 0 } };
    const shell = makeShell(this.globals, site, this.models, own);
    const pebbles = makePebbles(this.globals, site, page, own, GLASS[i]);
    shell.group.add(...pebbles.all);
    const reef = makeReef(this.globals, site, this.reefModels, this.textures, i);
    const letters = { uSkin: own.uSkin, uRise: { value: 1 }, uShine: { value: 0 } };
    const title = makeTitle(this.globals, site, this.models[`title${i + 1}`], letters), number = makeTitle(this.globals, site, this.models[`number${i + 1}`], letters);
    const words = new THREE.Group();
    words.add(title.mesh, number.mesh);
    const relic = RELICS[i]({ globals: this.globals, site, models: this.models, reef: this.reefModels, side });
    relic.object.userData.asleep = true;
    root.add(reef, shell.group, words, relic.object);
    return { project, side, eye, ahead, root, site, page: null, own, reef, shell, pebbles, title, number, letters, words, relic, open: 0, age: 99, wants: false, row: -1, home: new THREE.Vector3(), pass: 0, hot: [0, 0, 0, 0, 0], lines: [0, 0, 0] };
  }

  /** Composes every place for the shape of the window (see layout.js). */
  arrange(w, h) {
    const form = (this.form = compose(w, h)), { away, shell, words, relic, room } = form;
    [this.place.wide, this.place.tall, this.place.back] = room;
    for (const s of this.sites) {
      s.root.position.copy(s.eye).addScaledVector(s.ahead, away);
      s.root.lookAt(s.eye);
      s.root.updateMatrixWorld(true);
      s.shell.group.scale.setScalar(shell.s);
      s.shell.shape(shell.grow);
      s.shellAt = shell.x * s.side;
      s.wordsAt = words.x * s.side;
      const wide = words.room / 2, top = s.title.lay(0, words.ground === undefined ? 0 : words.ground + (s.title.single ? .11 : 0), words.room, words.tall); // a title of one line hangs free above the corals
      s.number.lay(0, top + words.gap, 1, words.number, -(form.kind === 'wide' ? .55 : Math.min(wide, s.title.half)));
      s.wordsY = words.ground === undefined ? words.y - (top + words.gap + words.number) / 2 : words.y;
      s.home.set(relic.x * s.side, relic.y, relic.z);
      s.relic.from?.(s.shellAt - s.home.x, form.from[0] - relic.y - .3, form.from[1]);
      // the rocks go with the shell that stands on them
      const k = shell.s / .93;
      s.reef.scale.setScalar(k);
      s.reef.position.set(s.shellAt + k * .68 * s.side, shell.y + k * .75, 0);
      // where one really swims through between the two
      let best = 9;
      for (let m = -1; m <= 1; m += .05) {
        const p = s.root.worldToLocal(this.paths.cam.getPointAt(clamp(s.project.progress + (away + m) / this.long, 0, 1)));
        if (Math.abs(p.z) < best) { best = Math.abs(p.z); s.pass = p.x; }
      }
    }
  }

  /** Lays out the writing of one project (or of all) for this window: the text is painted anew only when the shape has changed. */
  write(only) {
    for (const s of only === undefined ? this.sites : [this.sites[only]]) {
      const { leaf, shell } = this.form, old = s.own.uPage.value;
      s.page = leaf ? layLeaf(s.project, leaf) : layPage(s.project);
      const { x, y, w, h } = s.page.sheet;
      s.own.uPage.value = s.pebbles.values.uPage.value = s.page.picture;
      s.own.uSheet.value.set(x, y, w, h);
      s.own.uHalo.value = s.page.halo;
      s.own.uFoot.value = s.page.foot || 0;
      s.own.uInk.value = leaf ? 1.12 : .9; // a phone is also read in the sun
      s.pebbles.lay(s.page, (at, high) => this.floor(at, ungrown(high, shell.grow)));
      if (old) old.dispose();
    }
  }

  onMouseMove(x, y) { this.mouse.set(x, y); this.tilt.set(x, y); this.lamp = 1; }

  /** Where a finger lies, a lamp shines. */
  onTouch(x, y, down) { this.mouse.set(x, y); this.lamp = this.finger = down ? 1 : 0; this.touched = true; }

  /** A click or a tap on a treasure wakes it. */
  onClick(x, y) {
    if (x !== undefined) { this.mouse.set(x, y); this.ray.setFromCamera(this.mouse, this.camera); }
    for (const s of this.sites) if (s.root.visible && s.open > .8 && this.nearness(s) > .3) s.relic.poke();
  }

  /** How close the pointer is to a treasure: 1 = on it. */
  nearness(s) {
    const { object } = s.relic, point = this.pointAt(object.parent, object.position.z, this.spot);
    return Math.exp((-point.distanceToSquared(s.site.uGlowAt.value) * 6.5) / this.form.relic.s ** 2);
  }

  /** Where the mouse points to, on a plane that stands at `z` in this group. */
  pointAt(group, z, into) {
    into.set(0, 0, 1).transformDirection(group.matrixWorld);
    this.plane.setFromNormalAndCoplanarPoint(into, new THREE.Vector3(0, 0, z).applyMatrix4(group.matrixWorld));
    return this.ray.ray.intersectPlane(this.plane, into) || into.set(0, 0, 9999);
  }

  update(time, dt, progress = 0) {
    sea.uTime.value = time;
    sea.uView.value.y = 32 / 90 / this.camera.projectionMatrix.elements[5]; // the water behind everything is a picture 90 m high, 32 m away
    const scroll = dt > 0 && this.last !== undefined ? clamp((progress - this.last) / dt, -.3, .3) : 0;
    this.last = progress;
    this.look.lerp(this.tilt, soft(dt, 3.2));
    this.ray.setFromCamera(this.mouse, this.camera);
    let calm = 0, lamp = 0, room = 0;
    this.hand = false;
    for (const s of this.sites) {
      const left = (s.project.progress - progress) * this.long; // metres until one stands before it
      s.root.visible = left < SEEN - STAND && left > -STAND - 3.5;
      if (!s.root.visible) {
        if (s.open && Math.abs(left) > SEEN) { s.open = 0; s.wants = false; }
        continue;
      }
      if (s.wants ? left > 15 : left < (this.form.over ? 12 : 9.5)) { // a phone glides faster: it opens a little earlier
        s.wants = !s.wants;
        if (s.wants) s.age = 0;
      }
      s.left = left;
      s.age += dt;
      s.open = clamp(s.open + (s.wants ? dt / 2.9 : -dt / 1.8), 0, 1);
      this.play(s, { time, dt, scroll, left });
      calm = Math.max(calm, s.open * smoothstep(left, -3.5, -.5) * (1 - smoothstep(left, 2, 7)));
      lamp = Math.max(lamp, s.open);
      const much = smoothstep(s.open, .05, .7) * (1 - smoothstep(-left, .5, 3.5));
      if (much > room) {
        room = much;
        this.place.to.copy(s.root.matrixWorld).invert();
      }
    }
    this.place.much = room;
    this.room = room > .001 ? this.place : null;
    this.calm += (calm - this.calm) * soft(dt, 4);
    sea.uLampOn.value += (lamp * this.lamp - sea.uLampOn.value) * soft(dt, 3);
  }

  play(s, { time, dt, scroll, left }) {
    const { shell, side, open, relic, words, own, letters, pebbles, page } = s, x = this.look.x, y = this.look.y, form = this.form, { over } = form;
    // It makes way for whoever swims on: on a computer it moves to the side, on a phone, which it fills, it leans back and one swims over it.
    const aside = smoothstep(-left, .3, STAND - .6), gap = s.pass * aside, bend = over ? smoothstep(-left, -.1, STAND - 1.4) : 0;
    const lid = swing(open / .62), breath = Math.sin(time * .9 + s.project.index) * .012;
    if (over) {
      shell.group.position.set(s.shellAt + gap * .5, form.shell.y - .5 * bend, 0);
      shell.group.rotation.set(form.shell.lean - y * .012 - 1.42 * bend, side * form.shell.turn + x * .03, 0, 'YXZ');
    } else {
      shell.group.position.set(s.shellAt + gap - side * .42 * aside, form.shell.y, -.12 * aside);
      shell.group.rotation.set(form.shell.lean - y * .022, side * (form.shell.turn + .42 * aside) + x * .045, 0, 'YXZ');
    }
    const [tall, more] = form.shell.grow, longer = smoothstep(open, .08, .52);
    own.uGrow.value.set(tall, more * longer);
    shell.lid.rotation.x = LID * lid + breath + (1 - Math.min(1, open * 4)) * (.035 + .02 * Math.max(0, Math.sin(time * 1.7)));
    own.uRead.value = smoothstep(open, over ? .42 : .30, .92);
    own.uFlash.value = Math.sin(Math.PI * clamp(open / .75, 0, 1)) * (s.wants ? 1 : .3) + .22 + .05 * Math.sin(time * .6 + s.project.index);
    pebbles.values.uLaid.value = clamp((open - .45) / .55, 0, 1);
    pebbles.values.uAge.value = s.age;
    const off = over && form.kind === 'up' ? .15 : .34, lift = form.kind === 'up' ? .7 * aside : 0;
    words.position.set(s.wordsAt + gap + side * off * aside, s.wordsY + lift, form.words.z);
    words.rotation.set(-y * .03, -.05 * side - side * .25 * aside + x * .05, 0);
    letters.uRise.value = clamp((open - .28) / .72, 0, 1);
    letters.uShine.value = own.uFlash.value * .25;
    // the treasure: out of the shell, in an arc, to its place
    const way = relic.whole ? 1 : clamp((open - .14) / .66, 0, 1), e = way * way * (3 - 2 * way);
    relic.object.position.set(lerp(s.shellAt, s.home.x, e) + (gap + side * off * aside) * e, lerp(form.from[0], s.home.y, e) + lift + Math.sin(e * Math.PI) * .16 + Math.sin(time * .7 + s.project.index) * .012, lerp(form.from[1], s.home.z, e) + Math.sin(e * Math.PI) * .55);
    relic.object.scale.setScalar(form.relic.s * (over && relic.long || 1) * (relic.whole ? 1 : .05 + .95 * smoothstep(way, .02, .95)));
    relic.object.visible = open > .02;
    s.root.updateMatrixWorld(true);
    const here = relic.object.getWorldPosition(s.site.uGlowAt.value);
    s.site.uGlow.value = .75 * smoothstep(open, .1, .5) + own.uFlash.value * .5;
    // the mouse: a lamp, and a hand that points
    const reading = open > .9 && left > -1.5 && left < 6, point = this.pointAt(relic.object.parent, relic.object.position.z, this.spot);
    const active = !this.touched || this.finger; // a finger that has left the glass points nowhere
    s.near = Math.exp((-point.distanceToSquared(here) * 6.5) / form.relic.s ** 2) * (reading && active ? 1 : 0);
    if (!active) point.set(0, 0, 9999);
    relic.update({ time, dt, scroll, x, y, high: over ? s.home.y / STAND : 0, open: smoothstep(open, .05, .8), point, ray: this.ray.ray, near: smoothstep(s.near, .15, .5) });
    if (s.near > .35) this.hand = true;
    const at = shell.group.worldToLocal(this.pointAt(shell.group, -.2, new THREE.Vector3())), { sheet } = page;
    const inside = reading && active && at.x > sheet.x && at.x < sheet.x + sheet.w && at.y > sheet.y - .15 && at.y < sheet.y + sheet.h;
    const row = inside ? page.rows.findIndex((r) => at.y > r.y0 && at.y < r.y1 && at.x > r.x0 && at.x < r.x1) : -1;
    // the pebbles lie at different depths: where does the line of sight pass them?
    const from = shell.group.worldToLocal(this.camera.getWorldPosition(new THREE.Vector3())), tag = inside ? page.tags.findIndex((t) => { const k = (from.z - t.z) / (from.z - at.z); return Math.abs(from.x + (at.x - from.x) * k - t.x) < t.half && Math.abs(from.y + (at.y - from.y) * k - t.y) < page.pebble * 1.2; }) : -1;
    const q = own.uRow.value;
    if (row >= 0) { // the light glides from line to line
      const r = page.rows[row], k = q.z < .05 ? 1 : soft(dt, 12);
      q.x += (r.y0 - q.x) * k;
      q.y += (r.y1 - q.y) * k;
    }
    q.z += ((row >= 0 ? 1 : 0) - q.z) * soft(dt, 7);
    s.lines.forEach((v, i) => (pebbles.values.uLines.value[i] = s.lines[i] = v + ((i === row ? 1 : 0) - v) * soft(dt, 9)));
    s.hot.forEach((v, i) => (pebbles.values.uHot.value[i] = s.hot[i] = v + ((i === tag ? 1 : 0) - v) * soft(dt, 9)));
    if (reading && active) sea.uLamp.value.lerp(inside ? this.pointAt(shell.group, -.2, this.spot) : this.pointAt(s.root, -.05, this.spot), soft(dt, 14));
  }

  /** The pearl of every open shell is painted before the picture itself. */
  paint(renderer, camera) {
    this.turn = (this.turn || 0) + 1;
    for (const s of this.sites) if (s.root.visible && (s.open > 0 || !s.painted) && (!s.painted || s.left < 7 || this.turn % 4 < 2)) {
      s.shell.paint(renderer, camera, s.painted ? this.turn % 2 : undefined); // far away every other time will do
      s.painted = true;
    }
  }

  /** Behind the loader every pearl is painted once, so that nothing has to be made ready on the way. */
  rehearse(renderer, camera) {
    for (const s of this.sites) s.shell.paint(renderer, camera);
    renderer.setRenderTarget(null);
  }

  /** Round lights are measured in dots of the picture. */
  resize(width, height, ratio) {
    const shape = `${width}x${height}`;
    if (shape !== this.shape) { // turned in the hand, or the window has changed: the places at once, the writing one shell after the other
      const first = this.shape === undefined;
      this.shape = shape;
      this.arrange(width, height);
      if (!first) {
        clearTimeout(this.writing);
        const near = [...this.sites.keys()].sort((a, b) => Math.abs(this.sites[a].left ?? 999) - Math.abs(this.sites[b].left ?? 999));
        const next = () => { this.write(near.shift()); if (near.length) this.writing = setTimeout(next, 60); };
        this.writing = setTimeout(next, 120);
      }
    }
    sea.uView.value.x = 1 / Math.floor(height * ratio);
    const dots = height * ratio * .030;
    for (const s of this.sites) {
      s.pebbles.values.uDots.value = dots;
      s.relic.resize?.(dots);
    }
  }
}

export { projects, typefaces };
