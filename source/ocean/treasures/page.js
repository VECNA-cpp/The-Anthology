// The page inside a shell: the text is laid out here and becomes an inlay of light mother-of-pearl (red) and gold (green).
import * as THREE from 'three';

export const PAGE = { x: -.9, y: .02, w: 1.8, h: 1.575 }; // the part of the shell it covers, in metres
const WIDE = 2048, HIGH = 1792;
const DOTS = WIDE / PAGE.w; // to a metre

const lines = (g, text, wide) => {
  const out = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > wide) {
      out.push(line);
      line = word;
    } else line = next;
  }
  return out.concat(line);
};
/** Breaks a text so that all its lines are about equally long: no single word is left alone. */
const even = (g, text, wide) => {
  const n = lines(g, text, wide).length;
  let lo = wide * .4, hi = wide;
  while (hi - lo > 4) {
    const mid = (lo + hi) / 2;
    if (lines(g, text, mid).length > n) lo = mid;
    else hi = mid;
  }
  return lines(g, text, hi);
};

/** Lays out one project. Gives the picture and where its rows and pebbles are (in metres, in the shell). */
export function layPage(project) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDE;
  canvas.height = HIGH;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000';
  g.fillRect(0, 0, WIDE, HIGH);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'center';
  const mid = WIDE / 2, ink = (white, gold = 0) => (g.fillStyle = `rgb(${Math.round(white * 255)},${Math.round(gold * 255)},0)`);
  const X = (px) => PAGE.x + px / DOTS, Y = (px) => PAGE.y + PAGE.h - px / DOTS;
  const face = (weight, size, family, space = 0) => {
    g.font = `${weight} ${size}px ${family}`;
    g.letterSpacing = `${space}px`;
  };
  const OUTFIT = '"Outfit", "Segoe UI", sans-serif', CINZEL = '"Cinzel", Georgia, serif', RAJ = '"Rajdhani", "Segoe UI", sans-serif';
  // How big the letters may be, so that every project fills its shell just as well.
  const measure = (k) => {
    face(800, 70 * k, CINZEL, 1);
    const role = even(g, project.role, 1330);
    face(400, 41 * k, OUTFIT, .3);
    const long = lines(g, project.desc, 1500), last = g.measureText(long[long.length - 1]).width, desc = last < 420 ? even(g, project.desc, 1500) : long;
    face(400, 36 * k, OUTFIT, .2);
    const high = project.highlights.map((h) => even(g, h, 1360));
    const rows = high.reduce((n, h) => n + h.length, 0);
    return { k, role, desc, high, tall: 60 + role.length * 82 * k + 74 + desc.length * 58 * k + 44 + rows * 47 * k + high.length * 20 * k + 26 + 2 * 122 };
  };
  let m = measure(1.3);
  for (let k = 1.28; k > .7 && m.tall > 1390; k -= .02) m = measure(k);
  const { k } = m;
  let y = 300 + Math.max(0, (1390 - m.tall) * .4);
  // who, and when
  face(700, 33, RAJ, 5);
  ink(0, 1);
  g.fillText(project.company, mid, y);
  y += 22;
  face(800, 70 * k, CINZEL, 1);
  ink(1);
  for (const line of m.role) {
    y += 82 * k;
    g.fillText(line, mid, y);
  }
  // when: between two fine lines
  y += 58;
  face(600, 31, RAJ, 7);
  ink(0, 1);
  g.fillText(project.period, mid, y);
  const half = g.measureText(project.period).width / 2 + 34;
  for (const s of [-1, 1]) {
    const fade = g.createLinearGradient(mid + s * half, 0, mid + s * (half + 330), 0);
    fade.addColorStop(0, 'rgb(0,230,0)');
    fade.addColorStop(1, 'rgb(0,0,0)');
    g.fillStyle = fade;
    g.fillRect(s > 0 ? mid + half : mid - half - 330, y - 12, 330, 2.5);
  }
  y += 16;
  face(400, 41 * k, OUTFIT, .3);
  ink(.94);
  for (const line of m.desc) {
    y += 58 * k;
    g.fillText(line, mid, y);
  }
  y += 44;
  // what it can do: one row each, a real pearl in front of it
  g.textAlign = 'left';
  face(400, 36 * k, OUTFIT, .2);
  const wide = Math.max(...m.high.flat().map((l) => g.measureText(l).width)), left = mid - (wide - 64) / 2;
  const rows = m.high.map((text) => {
    const top = y;
    ink(.86);
    for (const line of text) {
      y += 47 * k;
      g.fillText(line, left, y - 6);
    }
    y += 20 * k;
    return { y0: Y(y - 8 * k), y1: Y(top - 2), x: X(left - 54), y: Y(top + 35 * k), x0: X(left - 90), x1: X(left + wide + 30) };
  });
  y += 26;
  // what it is made with: pebbles of sea glass, their names stay in the picture until the pebbles are laid
  const tags = [];
  face(600, 34, OUTFIT, .6);
  const size = project.tags.map((t) => g.measureText(t).width + 78), GAP = 26;
  let best;
  for (let cut = 1; cut <= size.length; cut++) { // two rows, about equally long, the upper one longer: the shell gets narrower
    const a = size.slice(0, cut).reduce((n, w) => n + w + GAP, -GAP), b = size.slice(cut).reduce((n, w) => n + w + GAP, -GAP);
    const cost = Math.abs(a - b * 1.12) + (a > 1480 ? 9e3 : 0) + (b > 1300 ? 9e3 : 0);
    if (!best || cost < best.cost) best = { cost, cut, a, b };
  }
  g.textAlign = 'center';
  project.tags.forEach((tag, i) => {
    const low = i >= best.cut, from = low ? best.cut : 0, x = mid - (low ? best.b : best.a) / 2 + size.slice(from, i).reduce((n, w) => n + w + GAP, 0) + size[i] / 2, at = y + 42 + (low ? 112 : 0);
    ink(1);
    g.fillText(tag, x, at + 12);
    tags.push({ x: X(x), y: Y(at), half: size[i] / 2 / DOTS });
  });
  // Two colours are all it needs: half the memory.
  const all = g.getImageData(0, 0, WIDE, HIGH).data, data = new Uint8Array(WIDE * HIGH * 2);
  for (let r = 0; r < HIGH; r++) {
    for (let c = 0, i = (HIGH - 1 - r) * WIDE * 4, o = r * WIDE * 2; c < WIDE; c++, i += 4, o += 2) {
      data[o] = all[i];
      data[o + 1] = all[i + 1];
    }
  }
  const picture = new THREE.DataTexture(data, WIDE, HIGH, THREE.RGFormat);
  picture.minFilter = THREE.LinearMipmapLinearFilter;
  picture.magFilter = THREE.LinearFilter;
  picture.generateMipmaps = true;
  picture.anisotropy = 4;
  picture.needsUpdate = true;
  return { picture, rows, tags, tagsTop: Y(y - 14) };
}

/** The writing needs its typefaces before it is laid out. If they do not come, it does without them. */
export const typefaces = () => Promise.race([
  Promise.all(['800 40px "Cinzel"', '400 40px "Outfit"', '600 40px "Outfit"', '600 40px "Rajdhani"', '700 40px "Rajdhani"'].map((f) => document.fonts.load(f))).catch(() => {}),
  new Promise((done) => setTimeout(done, 5000)),
]);
