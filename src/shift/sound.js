// The Last Human Shift · "Eastbound". Eighth notes at 102 bpm.
const PULSE = 30 / 102;
const MUTE_KEY = 'aftersight.shift.muted';
const hz = midi => 440 * 2 ** ((midi - 69) / 12);
const clamp = x => Math.max(0, Math.min(1, x));

// Bass, then four notes for the electric piano. Let open fifths ring
// under the melody so the little delivery chimes can land on any beat.
const VOICINGS = {
  D: [38, 57, 61, 64, 66], G: [31, 55, 59, 62, 69],
  A: [33, 52, 57, 61, 66], b: [35, 54, 57, 62, 66],
  e: [40, 55, 59, 62, 66], f: [42, 54, 57, 61, 64],
};
const BARS = 'GDbAGDeA' + 'GDbAGfeA' + 'bfGDeGAD' + 'bfGAeGAD';
const PHRASES = {
  0: [0, 0, 71, 74, 0, 69, 71],
  1: [69, 0, 66, 0, 0, 64],
  2: [62, 0, 0, 66, 0, 69],
  3: [0, 0, 64],
  6: [0, 66, 67, 0, 71, 0, 74],
  7: [73, 0, 69, 0, 64],
  8: [0, 0, 71, 74, 0, 69, 71],
  9: [69, 0, 66, 0, 0, 64],
  10: [62, 0, 0, 66, 0, 69, 71],
  11: [73, 0, 0, 0, 69],
  14: [0, 0, 76, 0, 74, 0, 71],
  15: [69, 0, 64, 0, 0, 66, 69],
  16: [71, 0, 0, 74, 0, 0, 78],
  17: [76, 0, 73, 0, 0, 69],
  18: [71, 0, 0, 67, 0, 0, 69],
  19: [66],
  22: [0, 0, 69, 73, 0, 76, 0, 73],
  23: [74],
  26: [0, 0, 71, 74, 0, 79],
  27: [76, 0, 0, 73, 0, 0, 69],
  28: [67, 0, 62, 0, 0, 66],
  29: [0, 67, 71, 0, 0, 69],
  30: [64, 0, 69, 0, 73, 0, 76],
  31: [74, 0, 0, 69, 0, 0, 66],
};

// Interval in seconds, followed by a miniature melody in the same key.
const CHIMES = {
  start: [0.09, 50, 57, 62, 66, 69],
  click: [0.04, 74],
  pickup: [0.075, 69, 76],
  drop: [0.071, 74, 78, 81, 86],
  send: [0.062, 64, 71, 76],
  ready: [0.13, 81, 78],
  finish: [0.105, 50, 57, 66, 69, 74, 78, 76, 81],
  choose: [0.08, 62, 69, 73, 74],
  rewind: [0.052, 86, 81, 78, 76, 74, 69, 66, 62, 57, 50],
  miss: [0.13, 66, 61, 59],
  tick: [0.04, 83],
};

function bus(ctx, to, level = 1) {
  const gain = ctx.createGain();
  gain.gain.value = level;
  gain.connect(to);
  return gain;
}

function wave(ctx, harmonics) {
  return ctx.createPeriodicWave(new Float32Array(harmonics.length), new Float32Array(harmonics));
}

export class ShiftSound {
  constructor() {
    this.muted = false;
    try { this.muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* private browsing */ }
    this.state = { driving: false, paused: false, speed: 0, era: 0 };
    this.last = {};
    this.step = 0;
    this.next = 0;
  }

  unlock() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio || this.muted) return;
    if (!this.ctx) {
      try { this.ctx = new Audio({ latencyHint: 'interactive' }); }
      catch { return; }
      this._connect();
      document.addEventListener('visibilitychange', () => this._audible(!document.hidden));
      window.addEventListener('pagehide', () => this._audible(false));
      window.addEventListener('pageshow', () => this._audible(!document.hidden));
    }
    if (!document.hidden && (!this.timer || this.ctx.state !== 'running')) this._audible(true);
  }

  toggle() {
    this.muted = !this.muted;
    try { localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0'); } catch { /* optional */ }
    if (this.muted) this._audible(false);
    else this.unlock();
    return this.muted;
  }

  _audible(on) {
    const c = this.ctx;
    if (!c) return;
    if (!on || this.muted) {
      this.master.gain.value = 0;
      clearInterval(this.timer);
      this.timer = null;
      c.suspend().catch(() => {});
      return;
    }
    this.master.gain.value = 0.87;
    if (c.state !== 'running') c.resume().catch(() => {});
    if (!this.timer) {
      // The audio clock keeps time even if a rendered frame runs long.
      this.timer = setInterval(() => this._schedule(), 80);
      this._schedule();
    }
  }

  _connect() {
    const c = this.ctx;
    this.master = bus(c, c.destination, 0);
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 5;
    limiter.knee.value = 8;
    limiter.connect(this.master);
    this.fx = bus(c, limiter);
    this.duck = bus(c, limiter);
    this.music = bus(c, this.duck, 0.52);
    this.keys = bus(c, this.music);
    // A single dotted eighth reflection across the valley.
    const echo = c.createDelay();
    echo.delayTime.value = 1.5 * PULSE;
    this.keys.connect(echo);
    echo.connect(bus(c, this.music, 0.23));
    this.piano = wave(c, [0, 1, 0.31, 0.13, 0.055, 0.024]);
    this.bell = wave(c, [0, 1, 0.18, 0, 0.02, 0.1]);
    this.bass = wave(c, [0, 1, 0.45, 0.15, 0.075]);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const hum = (shape) => {
      const source = c.createOscillator();
      source.setPeriodicWave(shape);
      const amp = bus(c, limiter, 0);
      source.connect(amp);
      source.start();
      return { pitch: source.frequency, volume: amp.gain };
    };
    this.motor = hum(wave(c, [0, 0.2, 1, 0.28, 0.52, 0.13, 0.08, 0.05, 0.14]));
    this.electric = hum(wave(c, [0, 1, 0.16, 0.09]));
    const wind = this._noiseSource();
    const road = bus(c, limiter, 0);
    this.road = road.gain;
    this.air = c.createBiquadFilter();
    this.air.type = 'bandpass';
    this.air.Q.value = 0.5;
    wind.connect(this.air).connect(road);
    wind.start();
  }

  _noiseSource() {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    return source;
  }

  _strike(source, to, at, seconds, volume, attack, pan = 0) {
    const env = bus(this.ctx, to, 0);
    if (pan && this.ctx.createStereoPanner) {
      const stereo = this.ctx.createStereoPanner();
      stereo.pan.value = pan;
      source.connect(stereo).connect(env);
    } else source.connect(env);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(volume, at + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  }

  _tone(to, at, pitch, seconds, volume, shape, pan = 0, endPitch = pitch) {
    const osc = this.ctx.createOscillator();
    if (shape) osc.setPeriodicWave(shape);
    osc.frequency.setValueAtTime(pitch, at);
    if (endPitch !== pitch) osc.frequency.exponentialRampToValueAtTime(endPitch, at + seconds * 0.56);
    this._strike(osc, to, at, seconds, volume, Math.min(0.012, seconds / 25), pan);
    osc.start(at);
    osc.stop(at + seconds);
  }

  _noise(to, at, center, end, seconds, volume, attack = 0.003, pan = 0) {
    const source = this._noiseSource();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(center, at);
    filter.frequency.exponentialRampToValueAtTime(end, at + seconds * 0.7);
    source.connect(filter);
    this._strike(filter, to, at, seconds, volume, attack, pan);
    source.start(at, Math.random());
    source.stop(at + seconds);
  }

  _schedule() {
    const now = this.ctx.currentTime;
    if (this.next < now) this.next = now + 0.02;
    while (this.next < now + 0.27) {
      const beat = this.step % 8;
      const bar = Math.floor(this.step / 8);
      this._beat(bar, beat, this.next + (beat % 2 ? 0.019 : 0));
      this.next += PULSE;
      this.step = (this.step + 1) % (BARS.length * 8);
    }
  }

  _beat(bar, beat, at) {
    const { driving, paused, urgent, era } = this.state;
    const moving = driving && !paused;
    const chord = VOICINGS[BARS[bar]];
    const root = chord[0];
    if (beat === 0 || (moving && beat === 5 && bar % 2 === 0)) {
      const long = beat === 0;
      for (let i = 1; i < 5; i++) {
        this._tone(this.keys, at + i * 0.012, hz(chord[i]), long ? 3.7 : 1.2,
          long ? 0.061 : 0.03, this.piano, i % 2 ? -0.39 : 0.39);
      }
    }
    const melody = PHRASES[bar]?.[beat];
    if (melody) this._tone(this.keys, at, hz(melody), 1.3, 0.085, this.bell, -0.08);
    if (!moving) return;
    if (beat === 0 || beat === 3 || beat === 4 || (beat === 7 && bar % 2)) {
      const note = root + (beat === 3 ? 12 : beat === 7 ? 7 : 0);
      this._tone(this.music, at, hz(note), beat % 2 ? 0.42 : 1.32, 0.126, this.bass);
    }
    if (beat === 0 || beat === 4 || (beat === 3 && bar % 2) || (urgent && beat % 2 === 0)) {
      this._tone(this.music, at, 132, 0.24, 0.24, null, 0, 41);
    }
    if (beat === 2 || beat === 6) {
      this._noise(this.music, at, 2500, 900, 0.23, 0.115);
      this._tone(this.music, at, 193, 0.14, 0.065, null, 0, 134);
    }
    if (beat % 2 || urgent) this._noise(this.music, at, 8200, 6200, 0.105, 0.035, 0.003, 0.36);
    // An answering arpeggio grows as the fleet goes electric.
    if (era > 0.12 && (beat % 2 || era > 0.72 || urgent)) {
      const note = chord[[1, 3, 2, 4, 2, 3, 4, 3][beat]] + 12;
      this._tone(this.keys, at, hz(note), 0.52, 0.035 * era, this.piano, 0.49);
    }
  }

  update(dt, state) {
    const prev = this.state;
    this.state = state;
    if (!this.ctx || !this.timer || this.ctx.state !== 'running') return;
    const { speed, boost, era, driving, paused } = state;
    const now = this.ctx.currentTime;
    const live = driving && !paused;
    const set = (param, value, fade = 0.075) => param.setTargetAtTime(value, now, fade);
    const v = clamp(Math.abs(speed) / 38);
    const thrust = clamp((Math.abs(speed) - Math.abs(prev.speed)) / Math.max(0.01, dt) / 11);
    const gear = Math.floor(v * 3.8);
    set(this.music.gain, paused ? 0.16 : live ? 0.91 : 0.52, 0.22);
    set(this.motor.pitch, 30 + v * 68 - gear * 11 + thrust * 9, 0.12);
    set(this.motor.volume, live ? (0.034 + v * 0.06 + thrust * 0.036) * (1 - 0.83 * era) : 0);
    set(this.electric.pitch, 103 + 379 * v + (boost ? 56 : 0), 0.14);
    set(this.electric.volume, live ? (0.009 + 0.026 * era) * v + (boost ? 0.021 : 0) : 0);
    set(this.air.frequency, 360 + v * 1190);
    set(this.road, live ? v * 0.115 + (boost ? 0.055 : 0) : 0);
    if (live && boost && !prev.boost) this._noise(this.fx, now, 350, 3700, 0.52, 0.18, 0.1);
  }

  play(id) {
    if (!this.ctx || !this.timer || this.muted || document.hidden) return;
    const now = this.ctx.currentTime;
    if (now - this.last[id] < (id === 'crash' ? 0.24 : 0.045)) return;
    this.last[id] = now;
    if (id === 'near') {
      this._noise(this.fx, now, 1850, 380, 0.43, 0.24, 0.09, -0.58);
      this._tone(this.fx, now, 410, 0.35, 0.058, null, -0.46, 182);
      return;
    }
    if (id === 'crash') {
      this._tone(this.fx, now, 139, 0.26, 0.34, this.bass, 0, 38);
      this._noise(this.fx, now, 1450, 300, 0.43, 0.43);
      this._noise(this.fx, now + 0.05, 5900, 1300, 0.28, 0.19);
      return;
    }
    const cue = CHIMES[id];
    if (!cue) return;
    const tap = id === 'click' || id === 'tick';
    const fanfare = id === 'finish' || id === 'drop';
    if (fanfare || id === 'start' || id === 'rewind') {
      const gain = this.duck.gain;
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(0.46, now, 0.025);
      gain.setTargetAtTime(1, now + cue[0] * cue.length, 0.25);
    }
    if (id === 'rewind') this._noise(this.fx, now, 4700, 260, 0.66, 0.15, 0.07);
    for (let i = 1; i < cue.length; i++) {
      const last = i === cue.length - 1;
      const at = now + (i - 1) * cue[0];
      const pitch = hz(cue[i]);
      this._tone(this.fx, at, pitch, tap ? 0.102 : last ? 0.86 : 0.28,
        tap ? 0.074 : 0.151, this.bell, last ? 0 : i % 2 ? -0.18 : 0.18);
      if (last && fanfare) this._tone(this.fx, at, pitch / 2, 1.47, 0.14, this.piano);
    }
  }
}
