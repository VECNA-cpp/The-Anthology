// How a treasure is composed for the shape of the window. A lying window shows the picture of the computer: shell and treasure side by
// side. An upright phone gets a shell that fills it from side to side, with the treasure and its title above. The writing is measured
// in dots of the screen: on every phone it is as large as there is room.
export const STAND = 4.55; // how far the eye is from a treasure when it stops there
const { min, max } = Math;

/** While it opens, a shell on a phone grows a longer body: rim and hinge keep their shape, what lies between them stretches. */
const FROM = .06, SPAN = 1.06;
const bow = (k) => (k < .2 ? 2.5 * k * k : k > .8 ? .8 - 2.5 * (1 - k) ** 2 : k - .1) / .8; // soft at both ends, even between them
export const GROW = /* glsl */ `
uniform vec2 uGrow; // how tall it is anyway, and how much longer it has grown
float bow(float k) { return (k < .2 ? 2.5 * k * k : k > .8 ? .8 - 2.5 * (1. - k) * (1. - k) : k - .1) / .8; }
void grow(inout vec3 p, inout vec3 n) {
  float k = clamp((p.y - ${FROM.toFixed(2)}) / ${SPAN.toFixed(2)}, 0., 1.), slope = uGrow.x + uGrow.y * min(1., 5. * min(k, 1. - k)) / ${(.8 * SPAN).toFixed(4)};
  p.y = p.y * uGrow.x + uGrow.y * bow(k); n = normalize(vec3(n.x, n.y / slope, n.z));
}
`;
export const grown = (y, [tall, more]) => y * tall + more * bow(min(1, max(0, (y - FROM) / SPAN)));
/** Which spot of the shell has come to lie at this height. */
export const ungrown = (y, grow) => {
  let lo = -.1, hi = 1.7;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (grown(mid, grow) < y) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
};

const PEAK = 1.61, WIDTH = 1.86; // the shell as it was made

/** `w`, `h`: the window. All places are metres before the eye, x counts towards the side of the title. */
export function compose(w, h) {
  const aspect = w / h;
  if (aspect >= 1 && h > 520) { // as on a computer
    const away = STAND * max(1, aspect / 1.95), k = away / STAND;
    return {
      kind: 'wide', away, over: false, room: [2.1, 1.4],
      shell: { x: -.68 * k, y: -.75, s: .93, grow: [1, 0], turn: .13, lean: -.06 },
      words: { x: .83 * k, y: 0, z: 0, room: 1.10, tall: .17, ground: -.60, number: .062, gap: .045 },
      relic: { x: .83 * k + .01, y: .275, z: -.25, s: 1 }, from: [-.12, .05], leaf: null,
    };
  }
  const up = aspect < 1, half = up ? max(.2778 / aspect, .45) : .285; // the lens: reefLens() in main.js
  const metre = h / (2 * STAND * half); // so many dots is one metre where the treasure stands
  const X = (px) => (px - w / 2) / metre, Y = (px) => (h / 2 - px) / metre;
  // the hollow of the shell lies a little farther back than its lips
  const size = (unit) => { const s = unit / metre; return s / (1 - (.2 * s) / STAND); }, back = (s) => (STAND + .2 * s) / STAND;
  if (up) {
    const small = h < 700, top = small ? 62 : 78; // the thread of dew hangs above
    const block = min(190, max(78, h * .158)); // treasure and title
    const unit = min(w * 1.02, h * .80, 860) / WIDTH, s = size(unit), f = back(s); // dots to one unit of the shell
    const peak = h / 2 - (h / 2 - (top + block - .01 * unit)) / f, hinge = h - .07 * unit, tall = 1.12, more = max(0, (hinge - peak) / unit - PEAK * tall);
    const relic = min(block * 1.22, w * .42), edge = max(14, (w - 620) / 2), rest = w - 2 * edge - relic - 8;
    return {
      kind: 'up', away: STAND, over: true, room: [1.5, 2.9, -4],
      shell: { x: 0, y: Y(hinge) * f, s, grow: [tall, more], turn: 0, lean: 0 },
      words: { x: (w / 2 - edge - rest / 2) / metre, y: Y(top + block * .47), z: .05, room: rest / metre, tall: (block * .30) / metre, number: (block * .105) / metre, gap: (block * .10) / metre },
      relic: { x: -(w / 2 - edge - relic / 2) / metre, y: Y(top + block * .50), z: .05, s: relic / metre / 1.12 },
      from: [Y(hinge) * f + 1.1 * s, .3],
      leaf: { unit, col: min(unit * 1.56, 640), top: (hinge - peak) / unit - .27, foot: (hinge - (h / 2 + (h / 2 - 15) / f)) / unit, narrow: unit * 1.24, neck: unit * 1.34 },
    };
  }
  // a phone held lying: the shell is as high as the picture
  const unit = min(h * .72, w * .33), s = size(unit), f = back(s), hinge = h + .10 * unit, tall = max(1, (hinge + .10 * unit) / (PEAK * unit)), wide = WIDTH * unit;
  const mid = max(wide * .5 + 6, w * .055 + unit * .80), free = w - mid - wide / 2 - w * .055, there = mid + wide / 2 + free / 2;
  return {
    kind: 'lying', away: STAND, over: true, room: [3, 1.5, -3],
    shell: { x: X(mid) * f, y: Y(hinge) * f, s, grow: [tall, 0], turn: .05, lean: 0 },
    words: { x: X(there), y: Y(h * .735), z: 0, room: min(free * .88, h * .72) / metre, tall: (h * .115) / metre, number: (h * .034) / metre, gap: (h * .03) / metre },
    relic: { x: X(there), y: Y(h * .33), z: -.1, s: min(h * .56, free) / metre / 1.12 },
    from: [Y(h * .45), .3],
    leaf: { unit, col: unit * 1.56, neck: unit * 1.5, top: (hinge - (h / 2 - (h / 2 - 46) / f)) / unit, foot: (hinge - (h / 2 + (h / 2 - 8) / f)) / unit, narrow: unit * 1.36 },
  };
}
