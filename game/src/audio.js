// Second Watch sound: every noise is synthesised in the browser.
// Engine hum from two oscillators and filtered noise, radio chimes
// for dispatch, a soft thump for the wheels. No audio files.

export class NightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineGain = null;
    this.engineOsc = null;
    this.propOsc = null;
  }

  ensure() {
    if (this.ctx || typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);
    // engine: low saw through a muffling filter, pitch follows throttle
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 62;
    this.propOsc = ctx.createOscillator();
    this.propOsc.type = 'square';
    this.propOsc.frequency.value = 124;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    this.propOsc.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.propOsc.start();
    // wind noise bed
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.wind = ctx.createBufferSource();
    this.wind.buffer = buffer;
    this.wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.wind.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.wind.start();
  }

  update(plane) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const running = plane.mode !== 'parked';
    const rpm = running ? 54 + plane.throttle * 58 : 0;
    this.engineOsc.frequency.setTargetAtTime(Math.max(30, rpm), t, 0.12);
    this.propOsc.frequency.setTargetAtTime(Math.max(60, rpm * 2.02), t, 0.12);
    this.engineGain.gain.setTargetAtTime(running ? 0.05 + plane.throttle * 0.075 : 0, t, 0.18);
    this.windGain.gain.setTargetAtTime(
      plane.mode === 'air' ? 0.012 + plane.turbulence * 0.05 + plane.speedKt / 9000 : 0, t, 0.25);
  }

  tone(freq, dur = 0.16, gain = 0.12, delay = 0, type = 'sine') {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const start = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, start + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  event(kind) {
    if (!this.ctx || this.muted) return;
    switch (kind) {
      case 'call': this.tone(880, 0.14, 0.1); this.tone(1174, 0.18, 0.1, 0.15); break;
      case 'dropCall': this.tone(659, 0.14, 0.09); this.tone(988, 0.16, 0.09, 0.14); break;
      case 'saved': this.tone(523, 0.2, 0.11); this.tone(659, 0.2, 0.11, 0.16); this.tone(784, 0.34, 0.12, 0.32); break;
      case 'loaded': this.tone(440, 0.14, 0.09); this.tone(554, 0.18, 0.09, 0.13); break;
      case 'lost': this.tone(330, 0.4, 0.11, 0, 'triangle'); this.tone(247, 0.55, 0.11, 0.3, 'triangle'); break;
      case 'greased': this.tone(196, 0.22, 0.14, 0, 'triangle'); this.tone(1046, 0.16, 0.07, 0.1); break;
      case 'firmLanding': this.tone(160, 0.24, 0.15, 0, 'triangle'); break;
      case 'hardLanding': this.tone(92, 0.4, 0.2, 0, 'triangle'); this.tone(185, 0.3, 0.1, 0.05, 'square'); break;
      case 'dropDone': this.tone(784, 0.15, 0.1); this.tone(1046, 0.24, 0.1, 0.13); break;
      case 'fuelLow': this.tone(988, 0.12, 0.1); this.tone(988, 0.12, 0.1, 0.18); break;
      case 'goAround': this.tone(587, 0.15, 0.1); this.tone(440, 0.22, 0.1, 0.15); break;
      case 'takeoff': this.tone(392, 0.18, 0.08); this.tone(587, 0.22, 0.08, 0.14); break;
      case 'dawn': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.4, 0.1, i * 0.22)); break;
      default: break;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
