import { gsap } from 'gsap';

const VOLUME = 0.32;
const ROOTS = [146.83, 174.61, 196.0, 220.0, 261.63, 293.66]; // every root has its own voice, and together they are one chord

/** A forest clearing, as an echo: soft, dark, two and a half seconds long. */
function clearing(ctx) {
  const n = Math.floor(ctx.sampleRate * 2.6), buffer = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buffer.getChannelData(c);
    let low = 0;
    for (let i = 0; i < n; i++) { const t = i / n; low += (Math.random() * 2 - 1 - low) * (0.45 - 0.38 * t); d[i] = low * (1 - t) ** 3.2; }
  }
  return new ConvolverNode(ctx, { buffer });
}

/** Looping jungle ambience, faded in and out as the biome opens and closes. */
export class JungleAudio {
  constructor() {
    this.ctx = null;
    this.playing = false;
  }

  unlock() {
    if (this.ctx) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try {
      const ctx = (this.ctx = new Context());
      this.element = new Audio('/Jungle-Biome/assets/audio/jungle-feel.mp3');
      this.element.loop = true;
      this.element.volume = 0.9;
      const highPass = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 50 });
      const lowPass = (this.lowPass = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 9500, Q: 0.7 }));
      this.life = new GainNode(ctx, { gain: 1 });
      this.gain = new GainNode(ctx, { gain: 0 });
      const compressor = new DynamicsCompressorNode(ctx, { threshold: -18, knee: 12, ratio: 4.5, attack: 0.005, release: 0.25 });
      const master = new GainNode(ctx, { gain: 0.65 });
      ctx.createMediaElementSource(this.element).connect(highPass).connect(lowPass).connect(this.life).connect(this.gain).connect(compressor).connect(master).connect(ctx.destination);
      this.voices = new GainNode(ctx, { gain: 0.9 });
      this.voices.connect(compressor);
      this.voices.connect(clearing(ctx)).connect(new GainNode(ctx, { gain: 0.55 })).connect(compressor);
      ctx.suspend();
    } catch (error) {
      console.warn('[jungle] audio unavailable', error);
      this.ctx = null;
    }
  }

  tone(frequency, { type = 'sine', gain = 0.1, attack = 0.01, decay = 1, delay = 0, to = frequency, glide = decay } = {}) {
    const { ctx } = this, t = ctx.currentTime + delay, o = new OscillatorNode(ctx, { type, frequency }), g = new GainNode(ctx, { gain: 0 });
    o.frequency.setValueAtTime(frequency, t);
    if (to !== frequency) o.frequency.exponentialRampToValueAtTime(to, t + glide);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    o.connect(g).connect(this.voices);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  /** Wood: struck softly, then the sap hums its way up. */
  wood(root, power = 1) {
    if (!this.playing) return;
    const f = ROOTS[root % ROOTS.length], g = 0.11 * power;
    this.tone(f, { gain: g, attack: 0.008, decay: 1.9 });
    this.tone(f * 2.01, { gain: g * 0.42, attack: 0.006, decay: 1.1 });
    this.tone(f * 3.98, { gain: g * 0.14, attack: 0.004, decay: 0.5 });
    this.tone(f / 2, { type: 'triangle', gain: g * 0.55, attack: 0.7, decay: 3.2 });
    [1.5, 2, 3].forEach((k, i) => this.tone(f * k, { gain: g * 0.16, attack: 0.5, decay: 2.2, delay: 0.5 + i * 0.45 }));
  }

  /** Water: a few drops, each one rising as real drops do. */
  water(power = 1) {
    if (!this.playing) return;
    for (let i = 0; i < 1 + Math.round(power * 2); i++) { const f = 420 + Math.random() * 420; this.tone(f, { gain: 0.10 * power / (1 + i), attack: 0.004, decay: 0.16, to: f * 2.1, glide: 0.09, delay: i * (0.06 + Math.random() * 0.10) }); }
  }

  /** A leaf rings, thin and clear, each one on its own note. */
  leaf(k = 0) {
    if (!this.playing) return;
    const f = ROOTS[(k * 2 + 1) % ROOTS.length] * 4;
    [1, 1.5, 2].forEach((m, i) => this.tone(f * m, { gain: 0.030 / (1 + i), attack: 0.004, decay: 1.3, delay: i * 0.07 }));
  }

  /** Large wings push off: every stroke a soft breath of air, further away each time. */
  wings(power = 1) {
    if (!this.playing) return;
    const { ctx } = this, air = (this.air ||= (() => { const n = ctx.sampleRate, b = ctx.createBuffer(1, n, n), d = b.getChannelData(0); let low = 0; for (let i = 0; i < n; i++) { low += (Math.random() * 2 - 1 - low) * 0.35; d[i] = low; } return b; })());
    let t = ctx.currentTime + 0.14;
    for (let i = 0; i < 9; i++) {
      const far = i / 9, s = new AudioBufferSourceNode(ctx, { buffer: air, playbackRate: 0.8 + Math.random() * 0.3 }), f = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 420 - far * 160, Q: 0.7 }), g = new GainNode(ctx, { gain: 0 }), p = new StereoPannerNode(ctx, { pan: -0.15 - far * 0.55 });
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.55 * power * (1 - far) ** 1.6, t + 0.07); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.25);
      s.connect(f).connect(g).connect(p).connect(this.voices); s.start(t, Math.random() * 0.6, 0.3);
      t += 0.27 + far * 0.14;
    }
  }

  /** A seed of light meets the pool. */
  seed() {
    if (this.playing) this.tone(ROOTS[Math.floor(Math.random() * ROOTS.length)] * (Math.random() < 0.5 ? 4 : 8), { gain: 0.012, attack: 0.005, decay: 0.9 });
  }

  /** All six voices together: the whole tree. */
  awake() {
    if (!this.playing) return;
    ROOTS.forEach((f, i) => {
      this.tone(f, { gain: 0.07, attack: 0.02, decay: 4.5, delay: i * 0.22 });
      this.tone(f * 2, { gain: 0.035, attack: 0.02, decay: 3.2, delay: 1.5 + i * 0.16 });
      this.tone(f / 2, { type: 'triangle', gain: 0.022, attack: 2.0, decay: 6.0, delay: 0.4 });
    });
  }

  /** The frost comes, and the forest falls silent. */
  hush(cold) {
    if (!this.ctx || !this.life || Math.abs(cold - (this.cold || 0)) < 0.015 && (cold > 0.001 || !this.cold)) return;
    this.cold = cold;
    this.life.gain.setTargetAtTime(1 - 0.90 * cold, this.ctx.currentTime, 0.25);
    this.lowPass.frequency.setTargetAtTime(9500 * 0.07 ** cold, this.ctx.currentTime, 0.25);
  }

  activate() {
    if (!this.ctx) return;
    this.playing = true;
    this.ctx.resume().catch(() => {});
    this.element.play().catch(() => {});
    gsap.to(this.gain.gain, { value: VOLUME, duration: 1.4, ease: 'power2.out', overwrite: 'auto' });
  }

  deactivate() {
    if (!this.ctx) return;
    this.playing = false;
    gsap.to(this.gain.gain, {
      value: 0,
      duration: 0.6,
      ease: 'power2.in',
      overwrite: 'auto',
      onComplete: () => {
        if (this.playing) return;
        this.element.pause();
        this.ctx.suspend().catch(() => {});
      },
    });
  }
}
