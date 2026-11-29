// audio.js — synthesized sound effects for Rubble Yard.
// One job: make every impact, snap and win audible with the Web Audio API.
// No audio files: every sound is an oscillator + a noise buffer, built here.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.noiseBuffer = null;
  }

  /** Create the AudioContext on the first user gesture (browsers require it). */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  /** A short tone blip (UI clicks, picks). */
  blip(freq = 440, dur = 0.06, type = 'sine', gain = 0.12) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** The thunk of a part landing. */
  place() {
    if (!this.enabled || !this.ctx) return;
    this.blip(180, 0.09, 'triangle', 0.2);
    this.blip(90, 0.12, 'sine', 0.22);
  }

  /** A wooden joint snapping: noise burst + a low crack. */
  snap() {
    if (!this.enabled || !this.ctx) return;
    this.noise(0.12, 0.25, 900);
    this.blip(140, 0.08, 'square', 0.08);
  }

  /** A soft impact thud, scaled by strength 0..1. */
  thud(strength = 0.5) {
    if (!this.enabled || !this.ctx) return;
    this.noise(0.08, 0.12 + strength * 0.15, 300);
    this.blip(70 + strength * 40, 0.1, 'sine', 0.1 + strength * 0.15);
  }

  /** An explosion: a big noise burst that falls away. */
  boom() {
    if (!this.enabled || !this.ctx) return;
    this.noise(0.5, 0.5, 220);
    this.blip(55, 0.45, 'sine', 0.4);
  }

  /** The win jingle: four rising notes. */
  win() {
    if (!this.enabled || !this.ctx) return;
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => this.blip(f, 0.16, 'triangle', 0.18), i * 110);
    });
  }

  /** Filtered noise burst (dust, impacts, explosions). */
  noise(dur, gain, cutoff) {
    if (!this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  /** Play the right sound for a world event (called from main.js). */
  playEvent(event) {
    if (!this.enabled) return;
    if (event.type === 'break') this.snap();
    else if (event.type === 'impact') this.thud(Math.min(1, event.strength / 22));
    else if (event.type === 'explode') this.boom();
  }
}
