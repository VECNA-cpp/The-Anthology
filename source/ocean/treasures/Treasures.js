// The five projects of the reef. Each is a treasure: a giant shell on a small reef of its own opens when somebody swims up to
// it. Inside, on dark pearl, is written what the project is; the treasure itself floats out and stays beside it.
import * as THREE from 'three';
import { projects } from './projects.js';
import { sea } from './water.js';
import { layPage, typefaces } from './page.js';
import { makeShell } from './shell.js';
import { layPebbles, HIGH } from './pebbles.js';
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
const STAND = 4.55; // how far the eye is from a treasure when it stops there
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
    this.look = new THREE.Vector2(); // the mouse, followed gently
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane();
    this.spot = new THREE.Vector3();
    this.lamp = 0;
    this.calm = 0; // how much of the picture belongs to reading
    this.hand = false;
    this.place = { to: new THREE.Matrix4(), much: 0 };
    this.room = null; // where fish have to make room
    this.sites = projects.map((project, i) => this.build(project, i));
    this.arrange(window.innerWidth / window.innerHeight);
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
    const page = layPage(project);
    const own = { uPage: { value: page.picture }, uGrain: sea.uGrain, uRow: { value: new THREE.Vector4() }, uSkin: { value: new THREE.Vector3(...SKINS[i]) }, uRead: { value: 1 }, uFlash: { value: 0 } };
    const shell = makeShell(this.globals, site, this.models, own);
    shell.group.scale.setScalar(.93);
    const pebbles = layPebbles(this.globals, site, page, own, GLASS[i], this.floor);
    shell.group.add(...pebbles.all);
    const reef = makeReef(this.globals, site, this.reefModels, this.textures, i);
    const letters = { uSkin: own.uSkin, uRise: { value: 1 }, uShine: { value: 0 } };
    const title = makeTitle(this.globals, site, this.models[`title${i + 1}`], letters), number = makeTitle(this.globals, site, this.models[`number${i + 1}`], letters);
    const words = new THREE.Group();
    words.add(title.mesh, number.mesh);
    const relic = RELICS[i]({ globals: this.globals, site, models: this.models, reef: this.reefModels, side });
    relic.object.userData.asleep = true;
    root.add(reef, shell.group, words, relic.object);
    return { project, side, eye, ahead, root, site, page, own, shell, pebbles, title, number, letters, words, relic, open: 0, age: 99, wants: false, row: -1, home: new THREE.Vector3(), pass: 0, hot: [0, 0, 0, 0, 0], lines: [0, 0, 0] };
  }

  /** Composes every place for the shape of the window: shell and treasure side by side, everything readable. */
  arrange(aspect) {
    const away = STAND * Math.max(1, aspect / 1.95, 1 / Math.min(1, aspect)), k = away / STAND; // very wide or very narrow windows are seen from a little farther away
    const wide = aspect > 1 ? k : 1;
    for (const s of this.sites) {
      s.root.position.copy(s.eye).addScaledVector(s.ahead, away);
      s.root.lookAt(s.eye);
      s.root.updateMatrixWorld(true);
      s.shellAt = -.68 * s.side * wide;
      s.wordsAt = .83 * s.side * wide;
      const top = s.title.lay(0, s.title.single ? -.49 : -.60, 1.10, .17); // a title of one line hangs free above the corals
      s.number.lay(0, top + .045, 1, .062, -.55);
      s.home.set(s.wordsAt + .01 * s.side, .275, -.25);
      // where one really swims through between the two
      let best = 9;
      for (let m = -1; m <= 1; m += .05) {
        const p = s.root.worldToLocal(this.paths.cam.getPointAt(clamp(s.project.progress + (away + m) / this.long, 0, 1)));
        if (Math.abs(p.z) < best) { best = Math.abs(p.z); s.pass = p.x; }
      }
    }
  }

  onMouseMove(x, y) { this.mouse.set(x, y); this.lamp = 1; }

  /** A click on a treasure wakes it. */
  onClick() {
    for (const s of this.sites) if (s.root.visible && s.near > .35 && s.open > .8) s.relic.poke();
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
    this.look.lerp(this.mouse, soft(dt, 3.2));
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
      if (s.wants ? left > 13 : left < 9.5) {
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
    const { shell, side, open, relic, words, own, letters, pebbles, page } = s, x = this.look.x, y = this.look.y;
    // it makes way for whoever swims on
    const aside = smoothstep(-left, .3, STAND - .6), gap = s.pass * aside;
    const lid = swing(open / .62), breath = Math.sin(time * .9 + s.project.index) * .012;
    shell.group.position.set(s.shellAt + gap - side * .42 * aside, -.75, -.12 * aside);
    shell.group.rotation.set(-.06 - y * .022, side * (.13 + .42 * aside) + x * .045, 0, 'YXZ');
    shell.lid.rotation.x = LID * lid + breath + (1 - Math.min(1, open * 4)) * (.035 + .02 * Math.max(0, Math.sin(time * 1.7)));
    own.uRead.value = smoothstep(open, .30, .92);
    own.uFlash.value = Math.sin(Math.PI * clamp(open / .75, 0, 1)) * (s.wants ? 1 : .3) + .22 + .05 * Math.sin(time * .6 + s.project.index);
    pebbles.values.uLaid.value = clamp((open - .45) / .55, 0, 1);
    pebbles.values.uAge.value = s.age;
    words.position.set(s.wordsAt + gap + side * .34 * aside, 0, 0);
    words.rotation.set(-y * .03, -.05 * side - side * .25 * aside + x * .05, 0);
    letters.uRise.value = clamp((open - .28) / .72, 0, 1);
    letters.uShine.value = own.uFlash.value * .25;
    // the treasure: out of the shell, in an arc, to its place
    const way = relic.whole ? 1 : clamp((open - .14) / .66, 0, 1), e = way * way * (3 - 2 * way);
    relic.object.position.set(lerp(s.shellAt, s.home.x, e) + (gap + side * .34 * aside) * e, lerp(-.12, s.home.y, e) + Math.sin(e * Math.PI) * .16 + Math.sin(time * .7 + s.project.index) * .012, lerp(.05, s.home.z, e) + Math.sin(e * Math.PI) * .55);
    relic.object.scale.setScalar(relic.whole ? 1 : .05 + .95 * smoothstep(way, .02, .95));
    relic.object.visible = open > .02;
    s.root.updateMatrixWorld(true);
    const here = relic.object.getWorldPosition(s.site.uGlowAt.value);
    s.site.uGlow.value = .75 * smoothstep(open, .1, .5) + own.uFlash.value * .5;
    // the mouse: a lamp, and a hand that points
    const reading = open > .9 && left > -1.5 && left < 6, point = this.pointAt(relic.object.parent, relic.object.position.z, this.spot);
    s.near = Math.exp(-point.distanceToSquared(here) * 6.5) * (reading ? 1 : 0);
    relic.update({ time, dt, scroll, x, y, open: smoothstep(open, .05, .8), point, ray: this.ray.ray, near: smoothstep(s.near, .15, .5) });
    if (s.near > .35) this.hand = true;
    const at = shell.group.worldToLocal(this.pointAt(shell.group, -.2, new THREE.Vector3())), over = reading && Math.hypot(at.x / .9, (at.y - .74) / .8) < 1;
    const row = over ? page.rows.findIndex((r) => at.y > r.y0 && at.y < r.y1 && at.x > r.x0 && at.x < r.x1) : -1;
    const tag = over ? page.tags.findIndex((t) => Math.abs(at.x - t.x) < t.half && Math.abs(at.y - t.y) < HIGH * 1.2) : -1;
    const q = own.uRow.value;
    if (row >= 0) { // the light glides from line to line
      const r = page.rows[row], k = q.z < .05 ? 1 : soft(dt, 12);
      q.x += (r.y0 - q.x) * k;
      q.y += (r.y1 - q.y) * k;
    }
    q.z += ((row >= 0 ? 1 : 0) - q.z) * soft(dt, 7);
    s.lines.forEach((v, i) => (pebbles.values.uLines.value[i] = s.lines[i] = v + ((i === row ? 1 : 0) - v) * soft(dt, 9)));
    s.hot.forEach((v, i) => (pebbles.values.uHot.value[i] = s.hot[i] = v + ((i === tag ? 1 : 0) - v) * soft(dt, 9)));
    if (reading) sea.uLamp.value.lerp(over ? this.pointAt(shell.group, -.2, this.spot) : this.pointAt(s.root, -.05, this.spot), soft(dt, 14));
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
    this.arrange(width / height);
    sea.uView.value.x = 1 / Math.floor(height * ratio);
    const dots = height * ratio * .030;
    for (const s of this.sites) {
      s.pebbles.values.uDots.value = dots;
      s.relic.resize?.(dots);
    }
  }
}

export { projects, typefaces };
