// One Drop: the way of the camera and the times of everything, shared by the two pages it leads through.
// f runs from 0 (resting Snow) to 360 (resting Ocean). Lengths are metres, seen from the middle of the hanging drop:
// x to the right, y up, z towards the visitor.
export const LETGO = 150, HIT = 252, LAST = 360;
export const SEEN = [185.4, 189.2]; // inside the drop, where its lens spreads one point over the whole picture, Snow becomes the Ocean
export const RADIUS = 0.0586;
export const GO = { x: 0.05, z: -1.25 }; // where the drop meets the sea, seen from the place where it hung
const SIZE = 0.052, SPEED = 0.0262;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const e = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, k) => a + (b - a) * k;

const FALL = [0], SINK = [0];
for (let q = 0; q < LAST + 3; q++) {
  const v = mix(0.00072 * Math.max(0, Math.min(q, 196) - LETGO), SPEED, e(188, 214, q));
  FALL.push(FALL[q] + (q < HIT ? v : 0)); SINK.push(SINK[q] + (q >= 232 ? SPEED * (1 - e(232, 272, q + 0.5)) : FALL[q + 1] - FALL[q]));
}
const between = (list, f) => { const i = Math.min(list.length - 2, Math.floor(f)); return mix(list[i], list[i + 1], f - i); };
/** how far the drop has fallen, and how far the camera has gone down with it (it brakes softly above the sea) */
export const fallen = (f) => between(FALL, f), sinks = (f) => between(SINK, f);
/** how high something at height y (seen from the hanging drop) is above the sea at that moment, for the camera */
export const overSea = (y, f) => y - sinks(f) + FALL[HIT] + SIZE;
/** how strongly the drop bends the light: when one touches it, it lets one in */
export const bend = (f) => mix(1.333, 1, e(187.2, 192, f));

/** the crown of water: height, radius, depth of the hollow, height of the jet in its middle; all from the simulated splash */
export function crown(f) {
  const d = Math.max(0, f - HIT), away = 1 - e(60, 100, d);
  return { d, h: 0.178 * (1 - Math.exp(-d / 17)) * e(0, 5, d) * away, r: 0.040 + 0.205 * (1 - Math.exp(-d / 24)) + 0.10 * e(56, 104, d), deep: 0.100 * (1 - Math.exp(-d / 12)) * (1 - e(48, 86, d)), jet: 0.085 * e(18, 44, d) * (1 - e(56, 84, d)) };
}

const by = (side, far, up, over, f) => { const c = crown(f); return [GO.x, -SIZE + c.h * up + over, GO.z + side * c.r * 1.12 * far]; }; // beside the crown (+1: before it, -1: behind it)
const hit = (x, y, z) => [GO.x + x, -SIZE + y, GO.z + z];
/** [f, place, looking at | [yaw, pitch] in degrees, lens in mm, focus, stop] */
const KEYS = [
  [0, [-7.012, 0.918, 14.923], [1.088, -0.382, 0.123], 29.4, 16, 16], [44, [-3.7, 0.10, 7.6], [0.45, 0.62, 0], 31, 7.8, 7], [86, [-0.80, -0.10, 2.75], [0.26, 0.36, 0], 39, 2.78, 1.6],
  [116, [-0.22, -0.06, 1.12], [0.07, 0.12, 0], 54, 1.13, 3], [138, [-0.11, -0.036, 0.73], [0.035, 0.048, 0], 64, 0.735, 5], [152, [-0.085, -0.02, 0.62], [0.02, 0.02, 0], 62, 0.62, 6],
  [170, [-0.035, 0, 0.37], [0, 0.01, -0.2], 52, 0.45, 9], [184, [-0.004, 0, 0.155], [0, 0], 44, 0.6, 18], [193, [0, 0, 0.052], [0, 0], 38, 0.7, 26], [202, [0, 0, -0.054], [0, -1], 33, 0.8, 22],
  [216, [-0.01, 0.05, -0.19], [0, -7], 32, 0.95, 9], [234, [-0.07, 0.12, -0.22], [-7, -7.6], 42, 1.03, 6], [252, [-0.09, 0.055, -0.19], [-7, -7.5], 52, 1.06, 6],
  [266, hit(-0.055, 0.235, 0.76), [-4, -11], 45, 0.74, 7], [276, hit(-0.030, 0.222, 0.545), [-2, -14], 38, 0.50, 9], [284, by(1, 2.0, 1, 0.080, 284), [0, -16], 32, 0.36, 11],
  [291.5, by(1, 1.08, 1, 0.05, 291), [0, -13], 27, 0.32, 16], [300, by(-1, 0.04, 1, 0.075, 300), [0, -6], 24.5, 0.28, 18], [309, by(-1, 1.10, 1, 0.13, 309), [0, -2], 23, 0.8, 18],
  [319, hit(0.01, 0.245, -0.46), [0, -3.5], 21.8, 2.5, 18], [332, hit(0.02, 0.46, -0.98), [0, -4], 20.6, 5, 18], [346, hit(0.01, 0.80, -1.75), [0, -2], 19.8, 8, 18], [LAST, hit(0, 1.0, -2.3), [0, 0], 19.448, 12, 18],
];
const RAD = Math.PI / 180, K = KEYS.map(([f, p, t, lens, focus, stop]) => {
  const d = t.length === 3 ? [t[0] - p[0], t[1] - p[1], t[2] - p[2]] : null, turn = d ? [Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2]))] : [t[0] * RAD, t[1] * RAD];
  return [f, ...p, ...turn, Math.log(lens), Math.log(focus), Math.log(stop)];
}), S = K.map((k) => k.map(() => 0));
for (let i = 1; i < K.length - 1; i++) for (let c = 1; c < 9; c++) { // smooth through every key, without swinging past it
  const h0 = K[i][0] - K[i - 1][0], h1 = K[i + 1][0] - K[i][0], a = (K[i][c] - K[i - 1][c]) / h0, b = (K[i + 1][c] - K[i][c]) / h1;
  S[i][c] = a * b > 0 ? (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b) : c === 4 || c === 5 ? (0.8 * (a * h1 + b * h0)) / (h0 + h1) : 0;
}
/** From inside the drop to the resting Ocean the camera follows one single curve, worked out as the smoothest there is (least change of
 *  acceleration) through the fall, over the crown and up to where one stands. Even steps of scrolling, so also of time: [x, height over
 *  the sea (log), z, yaw, pitch, lens (log)] (Jungle-Blender-Source/work/live/sea-smooth/smooth.mjs) */
const GLIDE_FROM = 257, GLIDE_STEP = 6, GLIDE = [
  [-0.001, 0.5771, 0.1006, 0.0016, 0.0007, 3.7095], [-0.0005, 0.551, 0.0827, 0.0008, 0.0008, 3.6837], [0, 0.5253, 0.0662, 0.0001, 0.0008, 3.6571], [0, 0.4995, 0.0498, -0.0001, -0.0001, 3.6352], [0, 0.4719, 0.0324, 0.0001, -0.0014, 3.6081], [0, 0.4308, 0.0071, -0.0001, -0.0048, 3.5688], 
  [-0.002, 0.3663, -0.0275, -0.0033, -0.0139, 3.5347], [-0.0071, 0.2716, -0.0678, -0.011, -0.0286, 3.5165], [-0.0159, 0.142, -0.1082, -0.0235, -0.0473, 3.521], [-0.028, -0.0241, -0.1433, -0.0402, -0.0673, 3.5494], [-0.042, -0.2247, -0.1699, -0.0594, -0.0865, 3.5992], [-0.0562, -0.4532, -0.1877, -0.0788, -0.1034, 3.6637], 
  [-0.0683, -0.6971, -0.1994, -0.0959, -0.1178, 3.7341], [-0.0764, -0.9389, -0.2099, -0.1086, -0.1303, 3.8011], [-0.0788, -1.1586, -0.2251, -0.1156, -0.1419, 3.8557], [-0.075, -1.3381, -0.2505, -0.1164, -0.154, 3.8914], [-0.0651, -1.4666, -0.2897, -0.1113, -0.1675, 3.904], [-0.0502, -1.5434, -0.3437, -0.1011, -0.1826, 3.8924], 
  [-0.0323, -1.577, -0.4107, -0.0872, -0.1988, 3.8578], [-0.0133, -1.581, -0.4872, -0.0712, -0.2146, 3.8031], [0.0049, -1.569, -0.5697, -0.0545, -0.228, 3.7328], [0.021, -1.5513, -0.6555, -0.0385, -0.2366, 3.6516], [0.0341, -1.5332, -0.7437, -0.0244, -0.2383, 3.5647], [0.0438, -1.5158, -0.835, -0.0128, -0.2315, 3.4769], 
  [0.05, -1.4961, -0.9318, -0.0041, -0.2156, 3.3925], [0.0533, -1.469, -1.0367, 0.0016, -0.1915, 3.3146], [0.0542, -1.4294, -1.1526, 0.0049, -0.1612, 3.2453], [0.0535, -1.3741, -1.2818, 0.0061, -0.1273, 3.1854], [0.0518, -1.3019, -1.4261, 0.0059, -0.0927, 3.1348], [0.0496, -1.214, -1.586, 0.0048, -0.0599, 3.0929], 
  [0.0475, -1.1123, -1.7607, 0.0033, -0.0309, 3.0587], [0.0456, -0.9996, -1.9479, 0.0017, -0.0068, 3.0314], [0.0442, -0.8792, -2.1437, 0.0002, 0.0117, 3.0103], [0.0434, -0.7549, -2.3437, -0.0011, 0.0246, 2.9944], [0.0431, -0.6304, -2.5425, -0.002, 0.0321, 2.9829], [0.0433, -0.5098, -2.7349, -0.0025, 0.0348, 2.975], 
  [0.0439, -0.3965, -2.9152, -0.0026, 0.0336, 2.97], [0.0449, -0.2941, -3.0785, -0.0024, 0.0296, 2.9672], [0.046, -0.2052, -3.2204, -0.002, 0.0237, 2.966], [0.0472, -0.132, -3.3376, -0.0015, 0.0172, 2.9659], [0.0483, -0.0756, -3.4282, -0.001, 0.011, 2.9663], [0.0491, -0.036, -3.4918, -0.0005, 0.0058, 2.9669], 
  [0.0497, -0.0121, -3.5303, -0.0002, 0.0022, 2.9674], [0.05, -0.0014, -3.5477, 0, 0.0003, 2.9677], [0.05, 0.0005, -3.5508, 0, -0.0001, 2.9678], [0.05, -0.0005, -3.5492, 0, 0.0001, 2.9677], [0.0504, 0.0087, -3.5644, 0.0002, -0.0021, 2.9682]
];
function glide(f) {
  const u = Math.max(0, (toS(f) - GLIDE_FROM) / GLIDE_STEP), j = Math.min(GLIDE.length - 4, Math.floor(u)), t = u - j, t2 = t * t, t3 = t2 * t, b = [(1 - 3 * t + 3 * t2 - t3) / 6, (3 * t3 - 6 * t2 + 4) / 6, (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6];
  return GLIDE[0].map((_, c) => b.reduce((v, k, i) => v + k * GLIDE[j + i][c], 0));
}
/** The camera at f: place, yaw, pitch, lens (mm), focus (m), stop. Its height still has to go down by sinks(f). */
export function way(f) {
  let i = 0; while (i < K.length - 2 && f > K[i + 1][0]) i++;
  const h = K[i + 1][0] - K[i][0], t = (f - K[i][0]) / h, t2 = t * t, t3 = t2 * t, v = K[i].map((a, c) => (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * h * S[i][c] + (3 * t2 - 2 * t3) * K[i + 1][c] + (t3 - t2) * h * S[i + 1][c]);
  const w = { x: v[1], y: v[2], z: v[3], yaw: v[4], pitch: v[5], lens: Math.exp(v[6]), focus: Math.exp(v[7]), stop: Math.exp(v[8]) }, on = e(190.5, 195, f);
  if (on > 0) { const g = glide(f); w.x = mix(w.x, g[0], on); w.y = mix(w.y, Math.exp(g[1]) - overSea(0, f), on); w.z = mix(w.z, g[2], on); w.yaw = mix(w.yaw, g[3], on); w.pitch = mix(w.pitch, g[4], on); w.lens = mix(w.lens, Math.exp(g[5]), on); }
  return w;
}
export const fov = (lens) => (2 * Math.atan(10.125 / lens) * 180) / Math.PI;

/** Scrolling and f are not the same: where much happens in little time, a turn of the wheel moves less. */
const PACE = [[0, 1.15], [40, 1.15], [90, 0.95], [130, 0.80], [146, 0.38], [160, 0.42], [176, 0.75], [185, 0.32], [193, 0.24], [204, 1.0], [242, 1], [253, 0.62], [285, 0.72], [306, 0.66], [330, 0.55], [360, 0.55]];
const LONG = [0]; for (let f = 0; f < LAST; f++) { let i = 0; while (i < PACE.length - 2 && f + 0.5 > PACE[i + 1][0]) i++; LONG.push(LONG[f] + 1 / mix(PACE[i][1], PACE[i + 1][1], e(PACE[i][0], PACE[i + 1][0], f + 0.5))); }
/** the whole way, measured in scrolling */
export const LENGTH = LONG[LAST];
export function toF(s) { let a = 0, b = LAST; while (b - a > 1) { const m = (a + b) >> 1; if (LONG[m] <= s) a = m; else b = m; } return a + clamp((s - LONG[a]) / (LONG[b] - LONG[a])); }
export const toS = (f) => between(LONG, clamp(f, 0, LAST));

