// The vines glow through CSS drop shadows. While a vine grows, those blurs have to be redone on every frame,
// which cost a third of the frame rate. So only while they move, the same glow is made of a few wide,
// faint strokes. At rest the original shadows are back.
const STEPS = 9;
const gauss = (x, s) => Math.exp((-x * x) / (2 * s * s)) / (s * Math.sqrt(2 * Math.PI));

/** Brightness of two stacked drop shadows at distance x from the middle of a line. */
function profile([a1, a2], lineWidth) {
  const step = 0.5, reach = 52, n = (reach * 2) / step + 1;
  const at = (i) => -reach + i * step;
  const line = Array.from({ length: n }, (_, i) => Math.max(0, Math.min(1, (lineWidth / 2 - Math.abs(at(i))) / step + 0.5)));
  const blur = (f, s) => f.map((_, i) => f.reduce((t, v, j) => t + v * gauss(at(i) - at(j), s) * step, 0));
  const near = blur(line, 6).map((v) => v * a1);
  const far = blur(line.map((v, i) => v + (1 - v) * near[i]), 12).map((v) => v * a2);
  const half = (n - 1) / 2;
  return { step, near: near.slice(half), far: far.slice(half) };
}

/** Adds the layered strokes behind a vine and returns them; they follow the same dash animation as the vine. */
export function addVineHalo(vine, [nearColour, nearAlpha], [farColour, farAlpha]) {
  const { step, near, far } = profile([nearAlpha, farAlpha], 2.2);
  const total = near.map((v, i) => 1 - (1 - v) * (1 - far[i]));
  const strokes = [];
  let below = 0;
  for (let k = 0; k < STEPS; k++) {
    const level = (total[0] * (k + 0.5)) / STEPS, upTo = (total[0] * (k + 1)) / STEPS;
    const i = Math.max(1, total.findIndex((v) => v < level)); // the stroke ends where the glow drops below its level
    const stroke = vine.cloneNode(false);
    stroke.removeAttribute('id');
    stroke.setAttribute('class', 'vine-halo');
    stroke.setAttribute('stroke-width', (i * step * 2).toFixed(2));
    stroke.setAttribute('stroke-opacity', ((upTo - below) / (1 - below)).toFixed(4));
    const slope = (f) => Math.max(0, f[Math.max(0, i - 4)] - f[Math.min(f.length - 1, i + 4)]);
    const share = Math.round((100 * slope(near)) / (slope(near) + slope(far) || 1));
    stroke.setAttribute('style', `stroke: color-mix(in srgb, ${nearColour} ${share}%, ${farColour})`);
    vine.before(stroke);
    strokes.push(stroke);
    below = upTo;
  }
  return strokes;
}
