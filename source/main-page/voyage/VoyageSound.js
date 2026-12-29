const OWN = '/voyage/', SECONDS = 5.4;
// What is heard, and from which moment of the journey (p) on. The sounds run on the clock of the film: scrolled faster they rise, scrolled back they run backwards.
const CUES = [{ name: 'climb', from: 0, gain: 0.95 }];
const FILES = { climb: OWN + 'climb.mp3', frost: OWN + 'frost.mp3' };

export class VoyageSound {
  constructor() {
    this.ctx = null;
    this.voices = new Map();
    this.buffers = {};
    this.loading = this.load().catch((e) => console.error('[voyage] sound', e));
  }

  /** Everything is unpacked behind the loading screen; that needs no permission yet. */
  async load() {
    const quiet = new OfflineAudioContext(2, 1, 44100);
    await Promise.all(Object.entries(FILES).map(async ([name, url]) => {
      const on = await quiet.decodeAudioData(await (await fetch(url)).arrayBuffer()), back = new AudioBuffer({ numberOfChannels: on.numberOfChannels, length: on.length, sampleRate: on.sampleRate });
      for (let c = 0; c < on.numberOfChannels; c++) back.copyToChannel(on.getChannelData(c).slice().reverse(), c);
      this.buffers[name] = { on, back };
    }));
  }

  /** Inside the click on "enter": from now on the browser lets us play. */
  unlock() {
    if (this.ctx) return;
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.master = this.ctx.createDynamicsCompressor();
    this.master.threshold.value = -12; this.master.ratio.value = 4; this.master.release.value = 0.2;
    this.volume = this.ctx.createGain();
    this.volume.gain.value = 0.62;
    this.master.connect(this.volume).connect(this.ctx.destination);
    this.rest(1500);
  }

  rest(after) { clearTimeout(this.sleep); this.sleep = setTimeout(() => this.ctx && this.ctx.suspend(), after); }
  wake() { clearTimeout(this.sleep); if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  start() { if (this.ctx) this.wake(); }

  /** p: moment of the journey, rate: how fast p moves per second (negative: back). */
  update(p, rate) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const pace = Math.min(1.8, Math.max(0.35, Math.abs(rate) * SECONDS)), way = rate < 0 ? -1 : 1, now = this.ctx.currentTime;
    for (const cue of CUES) {
      const pair = this.buffers[cue.name];
      if (!pair) continue;
      const length = pair.on.duration, at = (p - cue.from) * SECONDS, inside = at >= 0 && at < length - 0.05;
      let v = this.voices.get(cue);
      if (v) { v.at += (now - v.seen) * v.pace * v.way; v.seen = now; if (v.way !== way || Math.abs(v.at - at) > 0.16 || (!inside && way < 0)) { this.end(cue, 0.05); v = null; } }
      if (!v && inside) v = this.play(cue, pair, at, way, pace);
      if (v && Math.abs(v.pace - pace) > 0.015) { v.source.playbackRate.setTargetAtTime(pace, now, 0.05); v.pace = pace; }
    }
  }

  play(cue, pair, at, way, pace) {
    const { ctx } = this, now = ctx.currentTime, source = ctx.createBufferSource(), gain = ctx.createGain(), late = at > 0.06 || way < 0;
    source.buffer = way > 0 ? pair.on : pair.back;
    source.playbackRate.value = pace;
    gain.gain.setValueAtTime(late ? 0 : cue.gain, now);
    if (late) gain.gain.linearRampToValueAtTime(cue.gain, now + 0.05);
    source.connect(gain).connect(this.master);
    source.start(now, way > 0 ? at : pair.on.duration - at);
    const v = { source, gain, at, way, pace, seen: now };
    this.voices.set(cue, v);
    source.onended = () => { if (this.voices.get(cue) === v) this.voices.delete(cue); };
    return v;
  }

  end(cue, time) {
    const v = this.voices.get(cue), now = this.ctx.currentTime;
    this.voices.delete(cue);
    v.gain.gain.cancelScheduledValues(now); v.gain.gain.setTargetAtTime(0, now, time);
    v.source.stop(now + time * 6);
  }

  /** The flight is over; what still rings may ring out. */
  stop() { if (!this.ctx) return; for (const cue of [...this.voices.keys()]) if (this.voices.get(cue).way < 0) this.end(cue, 0.2); this.rest(4500); }

  /** Frost grows over the lens: the faster, the more it crackles. */
  freeze(change) {
    if (!this.ctx || !this.buffers.frost || !change) return;
    this.wake();
    if (!this.crackle) {
      const source = this.ctx.createBufferSource(), gain = (this.crackle = this.ctx.createGain());
      source.buffer = this.buffers.frost.on; source.loop = true; source.loopStart = 0.026; source.loopEnd = 4.026; gain.gain.value = 0; // mp3 adds a breath of silence at both ends
      source.connect(gain).connect(this.master);
      source.start();
    }
    const now = this.ctx.currentTime, loud = this.crackle.gain;
    loud.cancelScheduledValues(now); loud.setTargetAtTime(Math.min(0.55, 0.10 + Math.abs(change) * 45), now, 0.12); loud.setTargetAtTime(0, now + 0.35, 0.35);
    this.rest(4000);
  }
}
