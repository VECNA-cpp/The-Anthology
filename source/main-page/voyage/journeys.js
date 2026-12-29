// The journey between the jungle and Snow, as pure functions of p (0..1): forwards the water rises, freezes and falls; backwards time runs back.
// Between Snow and the ocean there is only One Drop: DropStory.js.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;
const mix3 = (a, b, k) => a.map((v, i) => mix(v, b[i], k));

// ── Up with the mist, down as snow ──────────────────────────────────────────
const climb = (q) => 17 * q * q * (0.35 + 0.65 * q);
const drifted = (p) => { const s = climb(Math.min(1, p / 0.5)), k = clamp((p - 0.5) / 0.5), f = 15 * (1 - (1 - k) ** 3); return [0.4 * Math.sin(p * 5), 0.30 * s - 0.62 * f, 0.95 * s + 0.72 * f]; };
export const snowfall = {
  seconds: 5.4,
  world: (p) => (p < 0.5 ? 0 : 1),
  awake: (i, p) => (i === 0 ? p < 0.5 : i === 1 && p > 0.462),
  scene(p, time, step, story) {
    const moved = drifted(p), old = drifted(clamp(p - step)), high = ease(0.30, 0.62, p);
    return {
      time, moved, before: moved.map((v, i) => v - old[i]), fov: 52,
      frost: Math.max(story * (1 - ease(0.52, 0.88, p)), 0.45 * ease(0.0, 0.40, p) * (1 - ease(0.54, 0.90, p))),
      veil: ease(0.35, 0.475, p) * (1 - ease(0.525, 0.72, p)), white: mix3([0.90, 0.935, 0.975], [0.70, 0.765, 0.85], high),
      clouds: { cover: ease(0.17, 0.42, p) * (1 - ease(0.60, 0.90, p)), shade: mix3([0.60, 0.70, 0.82], [0.47, 0.56, 0.68], high), light: mix3([1.0, 1.0, 1.0], [0.84, 0.885, 0.94], high), size: 1.05 },
      flakes: ease(0.06, 0.30, p) * (1 - ease(0.80, 1.0, p)), flakeLight: mix3([1, 1, 1], [0.93, 0.955, 0.98], high),
    };
  },
  jungle: (p) => clamp(p / 0.5),
  snow: (p) => clamp((p - 0.5) / 0.5),
};
