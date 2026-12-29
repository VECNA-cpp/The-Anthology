// The page inside a shell on a phone: laid out for exactly as much room as there is, in dots of the screen, so that everybody can read it.
import * as THREE from 'three';
import { lines, even } from './page.js';

const OUTFIT = '"Outfit", "Segoe UI", sans-serif', CINZEL = '"Cinzel", Georgia, serif', RAJ = '"Rajdhani", "Segoe UI", sans-serif';
const PAD = 26; // room for the halo of the letters

/** Splits things of these widths into rows; the fewest rows that fit, and of those the most even ones. `room(row, of)` = how wide a row may be. */
function split(sizes, gap, room) {
  const wide = (a, b) => sizes.slice(a, b).reduce((n, w) => n + w + gap, -gap);
  for (let n = 1; n <= sizes.length; n++) {
    let best;
    const go = (from, row, cuts, cost) => {
      if (row === n - 1) { const w = wide(from, sizes.length); if (w <= room(row, n) && (!best || cost + w * w < best.cost)) best = { cost: cost + w * w, cuts: [...cuts, sizes.length] }; return; }
      for (let to = from + 1; to <= sizes.length - (n - 1 - row); to++) { const w = wide(from, to); if (w <= room(row, n)) go(to, row + 1, [...cuts, to], cost + w * w); }
    };
    go(0, 0, [], 0);
    if (best) return best.cuts.map((to, i) => { const from = i ? best.cuts[i - 1] : 0; return { from, to, wide: wide(from, to) }; });
  }
  return sizes.map((w, i) => ({ from: i, to: i + 1, wide: w }));
}

/** `leaf`: { unit: dots to one unit of the shell, col: how wide the writing may be, top, foot: from where to where (in the shell), narrow, neck: how wide it is at the foot and below the rim } */
export function layLeaf(project, { unit, col, top, foot, narrow, neck }) {
  const high = (top - foot) * unit, W = Math.ceil(col + 2 * PAD), H = Math.ceil(high + 2 * PAD);
  const canvas = document.createElement('canvas');
  // powers of two: only those are halved cleanly, and the halo of the letters is read from the small copies
  canvas.width = W > 700 ? 2048 : 1024;
  canvas.height = H > 420 ? 2048 : 1024;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.scale(canvas.width / W, canvas.height / H);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'center';
  const sheet = { x: -W / 2 / unit, y: foot - PAD / unit, w: W / unit, h: H / unit }, mid = W / 2;
  const X = (px) => sheet.x + px / unit, Y = (px) => sheet.y + sheet.h - px / unit;
  const ink = (white, gold = 0) => (g.fillStyle = `rgb(${Math.round(white * 255)},${Math.round(gold * 255)},0)`);
  const face = (weight, size, family, space = 0) => { g.font = `${weight} ${size}px ${family}`; g.letterSpacing = `${space}px`; };
  const measure = (k) => {
    const small = Math.max(9.5, 11.5 * k), glass = 25 * k;
    face(800, 21.5 * k, CINZEL, .3);
    const role = even(g, project.role, neck);
    face(400, 14 * k, OUTFIT, .1);
    const desc = even(g, project.desc, col);
    face(400, 13 * k, OUTFIT, .05);
    const points = project.highlights.map((h) => lines(g, h, col - 20 * k)), rows = points.reduce((n, h) => n + h.length, 0);
    face(600, 11.6 * k, OUTFIT, .1);
    const size = project.tags.map((t) => g.measureText(t).width + 24 * k), gap = 7 * k;
    const tags = split(size, gap, (row, n) => (row === n - 1 ? narrow : row === n - 2 ? (narrow + col) / 2 : col));
    const fixed = small + 7 * k + role.length * 25.5 * k + 9 * k + small + 7 * k + desc.length * 19.2 * k + 12 * k + rows * 17.2 * k + 2 * 6 * k + 13 * k + tags.length * (glass + 7 * k) - 7 * k;
    return { k, small, glass, role, desc, points, size, gap, tags, tall: fixed };
  };
  let m = measure(1.5);
  for (let k = 1.48; k > .62 && m.tall > high; k -= .02) m = measure(k);
  const { k, small } = m, air = Math.min(15 * k, Math.max(0, high - m.tall) / 6); // what is left goes between the parts
  let y = PAD + Math.max(0, high - m.tall - 6 * air) * .5 + small * .8;
  // who
  face(700, small, RAJ, 1.5);
  ink(0, 1);
  while (g.measureText(project.company).width > neck * .92 && parseFloat(g.letterSpacing) > .3) g.letterSpacing = `${parseFloat(g.letterSpacing) - .2}px`;
  g.fillText(project.company, mid, y);
  y += small * .2 + 7 * k + air * .6;
  face(800, 21.5 * k, CINZEL, .3);
  ink(1);
  for (const line of m.role) { y += 25.5 * k; g.fillText(line, mid, y - 5 * k); }
  // when: between two fine lines
  y += 9 * k + small * .8 + air * .4;
  face(600, small, RAJ, 2.2);
  ink(0, 1);
  g.fillText(project.period, mid, y);
  const half = g.measureText(project.period).width / 2 + 12, long = Math.min(90, col / 2 - half);
  for (const s of [-1, 1]) {
    const fade = g.createLinearGradient(mid + s * half, 0, mid + s * (half + long), 0);
    fade.addColorStop(0, 'rgb(0,230,0)');
    fade.addColorStop(1, 'rgb(0,0,0)');
    g.fillStyle = fade;
    g.fillRect(s > 0 ? mid + half : mid - half - long, y - small * .35, long, .9);
  }
  y += small * .2 + 7 * k + air;
  face(400, 14 * k, OUTFIT, .1);
  ink(.97);
  for (const line of m.desc) { y += 19.2 * k; g.fillText(line, mid, y - 5 * k); }
  y += 12 * k + air * 1.5;
  // what it can do: one row each, a real pearl in front of it
  g.textAlign = 'left';
  face(400, 13 * k, OUTFIT, .05);
  const wide = Math.max(...m.points.flat().map((l) => g.measureText(l).width)), left = mid - (wide - 18 * k) / 2;
  const rows = m.points.map((text) => {
    const from = y;
    ink(.98);
    for (const line of text) { y += 17.2 * k; g.fillText(line, left, y - 4.6 * k); }
    const row = { y0: Y(y + 2 * k), y1: Y(from - 2 * k), x: X(left - 12 * k), y: Y(from + 8.4 * k), x0: X(left - 22 * k), x1: X(left + wide + 8) };
    y += 6 * k;
    return row;
  });
  y += 7 * k + air * 1.5;
  const start = 1 - (y - 3 * k) / H;
  // what it is made with: pebbles of sea glass
  const tags = [];
  g.textAlign = 'center';
  face(600, 11.6 * k, OUTFIT, .1);
  for (const { from, to, wide: all } of m.tags) {
    let x = mid - all / 2;
    for (let i = from; i < to; i++) {
      ink(1);
      g.fillText(project.tags[i], x + m.size[i] / 2, y + m.glass / 2 + 3.2 * k);
      tags.push({ x: X(x + m.size[i] / 2), y: Y(y + m.glass / 2), half: m.size[i] / 2 / unit });
      x += m.size[i] + m.gap;
    }
    y += m.glass + 7 * k;
  }
  // Two colours are all it needs: half the memory.
  const { width, height } = canvas, all = g.getImageData(0, 0, width, height).data, data = new Uint8Array(width * height * 2);
  for (let r = 0; r < height; r++) for (let c = 0, i = (height - 1 - r) * width * 4, o = r * width * 2; c < width; c++, i += 4, o += 2) { data[o] = all[i]; data[o + 1] = all[i + 1]; }
  const picture = new THREE.DataTexture(data, width, height, THREE.RGFormat);
  picture.unpackAlignment = 1;
  picture.minFilter = THREE.LinearMipmapLinearFilter;
  picture.magFilter = THREE.LinearFilter;
  picture.generateMipmaps = true;
  picture.anisotropy = 4;
  picture.needsUpdate = true;
  return { picture, rows, tags, sheet, pebble: m.glass / 2 / unit, pearl: (3.6 * k) / unit, halo: Math.log2(6 * Math.sqrt((width * height) / (W * H))), foot: start, k };
}
