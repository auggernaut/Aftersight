/* Web Audio API sound manager for AfterSight v2.
 * Handles dynamic valley -> AI music crossfade, looping river/valley ambience,
 * street-view mix modulation, zero-latency sound effects, iOS/mobile unlock,
 * persistent mute, and tab/background lifecycle safety.
 */

const STORAGE_KEY = 'aftersight.muted';

const BASE_MUSIC_GAIN = 0.55;
const BASE_AMBIENCE_GAIN = 0.35;
const BASE_SFX_GAIN = 0.8;

const MUSIC_EARLY_KEY = 'music-valley-early';
const MUSIC_AI_KEY = 'music-valley-ai';
const AMBIENCE_KEY = 'ambience-valley';

const AUDIO_FILES = {
  [MUSIC_EARLY_KEY]: 'music-valley-early.mp3',
  [MUSIC_AI_KEY]: 'music-valley-ai.mp3',
  [AMBIENCE_KEY]: 'ambience-valley.mp3',
  'sfx-pin-decision': 'sfx-pin-decision.mp3',
  'sfx-pin-story': 'sfx-pin-story.mp3',
  'sfx-choice-confirm': 'sfx-choice-confirm.mp3',
  'sfx-swoop-in': 'sfx-swoop-in.mp3',
  'sfx-swoop-out': 'sfx-swoop-out.mp3',
  'sfx-build': 'sfx-build.mp3',
  'sfx-ui-tap': 'sfx-ui-tap.mp3',
  'sfx-milestone': 'sfx-milestone.mp3',
};

// Real AI / compute / robotics arrival flags from src/sim/town.js & src/sim/engine.js
const AI_ARRIVAL_FLAGS = [
  ['keystoneOnRidge', 0.08],
  ['meridianOnRidge', 0.08],
  ['keystoneExpanded', 0.07],
  ['coopCompute', 0.07],
  ['coopComputeSmall', 0.04],
  ['robotCrewsCoop', 0.06],
  ['robotCrewsCorp', 0.06],
  ['lightsOutFactory', 0.06],
  ['corpRobotaxis', 0.05],
  ['shuttleCoop', 0.04],
  ['schoolLocalAi', 0.05],
  ['schoolAiData', 0.05],
  ['aiOnlyClinic', 0.04],
  ['hologramVenue', 0.05],
  ['botLibrary', 0.05],
  ['microHydroCompute', 0.05],
  ['muniFiber', 0.04],
  ['climateCluster', 0.05],
];

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function readStoredMuted() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStoredMuted(muted) {
  try {
    window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function resolveAudioUrl(filename) {
  try {
    return new URL(`assets/audio/${filename}`, document.baseURI).href;
  } catch {
    return `./assets/audio/${filename}`;
  }
}

function decodeAudio(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    try {
      const copy = arrayBuffer.slice(0);
      let settled = false;
      const onOk = (buf) => {
        if (!settled) {
          settled = true;
          resolve(buf);
        }
      };
      const onErr = (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      };
      const res = ctx.decodeAudioData(copy, onOk, onErr);
      if (res && typeof res.then === 'function') {
        res.then(onOk, onErr);
      }
    } catch (err) {
      reject(err);
    }
  });
}

export function computeAiBlend(state) {
  if (!state) return 0;

  // 1. Time elapsed (months since Mar 2026): up to 0.45 over 5 years
  const month = typeof state.month === 'number' ? state.month : 0;
  const timePart = clamp01(month / 60) * 0.45;

  // 2. AI / robotics / compute arrival flags in state.flags: up to 0.45
  const flags = state.flags || {};
  let flagRaw = 0;
  for (const [key, weight] of AI_ARRIVAL_FLAGS) {
    if (flags[key]) flagRaw += weight;
  }
  const flagPart = Math.min(0.45, flagRaw);

  // 3. Corporate presence above its starting value (12): up to 0.15
  const corp = typeof state.forces?.corporatePresence === 'number' ? state.forces.corporatePresence : 12;
  const corpPart = clamp01((corp - 12) / 60) * 0.15;

  return clamp01(timePart + flagPart + corpPart);
}

export class SoundManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.loopFadeGain = null;
    this.musicBusGain = null;
    this.earlyMusicGain = null;
    this.aiMusicGain = null;
    this.ambienceGain = null;
    this.sfxBusGain = null;

    this.rawBuffers = new Map(); // key -> ArrayBuffer
    this.decodedBuffers = new Map(); // key -> AudioBuffer
    this.decodingKeys = new Set();

    this.musicStarted = false;
    this.ambienceStarted = false;
    this.fadeStarted = false;
    this.earlySource = null;
    this.aiSource = null;
    this.ambienceSource = null;

    this._muted = readStoredMuted();
    this._unlocked = false;
    this._aiBlend = 0;
    this._streetMix = 0;
    this._lastSfx = null;
    this._pageHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;

    this.sfxCooldowns = new Map(); // key -> last play timestamp (ms)
    this.muteListeners = new Set();
    this._preloadStarted = false;
    this._boundUnlock = null;

    this._installDiagnosticHook();
    this._bindLifecycleEvents();
    this._bindUnlockEvents();
    this.preload();
  }

  get muted() {
    return this._muted;
  }

  get unlocked() {
    return this._unlocked;
  }

  get aiBlend() {
    return this._aiBlend;
  }

  get streetMix() {
    return this._streetMix;
  }

  get loadedCount() {
    return this.decodedBuffers.size;
  }

  get lastSfx() {
    return this._lastSfx;
  }

  get ctxState() {
    try {
      return this.ctx ? this.ctx.state : 'unavailable';
    } catch {
      return 'unavailable';
    }
  }

  onMuteChange(listener) {
    if (typeof listener === 'function') {
      this.muteListeners.add(listener);
    }
    return () => this.muteListeners.delete(listener);
  }

  _notifyMuteChange() {
    for (const fn of this.muteListeners) {
      try {
        fn(this._muted);
      } catch {
        // Never break audio flow from UI callbacks
      }
    }
  }

  _installDiagnosticHook() {
    try {
      const self = this;
      window.__aftersightAudio = {
        get muted() {
          return self._muted;
        },
        get unlocked() {
          return self._unlocked;
        },
        get aiBlend() {
          return self._aiBlend;
        },
        get loadedCount() {
          return self.decodedBuffers.size;
        },
        get lastSfx() {
          return self._lastSfx;
        },
        get streetMix() {
          return self._streetMix;
        },
        get ctxState() {
          return self.ctxState;
        },
      };
    } catch {
      // Ignore if window is unavailable
    }
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const now = ctx.currentTime;

      this.masterGain = ctx.createGain();
      this.masterGain.gain.setValueAtTime(this._muted ? 0 : 1, now);
      this.masterGain.connect(ctx.destination);

      this.loopFadeGain = ctx.createGain();
      this.loopFadeGain.gain.setValueAtTime(0.0001, now);
      this.loopFadeGain.connect(this.masterGain);

      this.musicBusGain = ctx.createGain();
      this.musicBusGain.gain.setValueAtTime(this._targetMusicBusGain(), now);
      this.musicBusGain.connect(this.loopFadeGain);

      this.earlyMusicGain = ctx.createGain();
      this.earlyMusicGain.gain.setValueAtTime(Math.cos(this._aiBlend * Math.PI * 0.5), now);
      this.earlyMusicGain.connect(this.musicBusGain);

      this.aiMusicGain = ctx.createGain();
      this.aiMusicGain.gain.setValueAtTime(Math.sin(this._aiBlend * Math.PI * 0.5), now);
      this.aiMusicGain.connect(this.musicBusGain);

      this.ambienceGain = ctx.createGain();
      this.ambienceGain.gain.setValueAtTime(this._targetAmbienceGain(), now);
      this.ambienceGain.connect(this.loopFadeGain);

      this.sfxBusGain = ctx.createGain();
      this.sfxBusGain.gain.setValueAtTime(BASE_SFX_GAIN, now);
      this.sfxBusGain.connect(this.masterGain);

      return ctx;
    } catch {
      this.ctx = null;
      return null;
    }
  }

  _targetMusicBusGain() {
    // Soften music smoothly down to ~0.7x in street view
    return BASE_MUSIC_GAIN * (1 - 0.3 * this._streetMix);
  }

  _targetAmbienceGain() {
    // Raise valley ambience smoothly up to ~1.6x in street view
    return BASE_AMBIENCE_GAIN * (1 + 0.6 * this._streetMix);
  }

  preload() {
    if (this._preloadStarted) return;
    this._preloadStarted = true;

    // Create a suspended AudioContext early when allowed so decodeAudioData can finish before first tap
    this._ensureContext();

    for (const [key, filename] of Object.entries(AUDIO_FILES)) {
      const url = resolveAudioUrl(filename);
      try {
        fetch(url)
          .then((resp) => {
            if (!resp || !resp.ok) return null;
            return resp.arrayBuffer();
          })
          .then((buf) => {
            if (!buf) return;
            this.rawBuffers.set(key, buf);
            this._decodeKey(key);
          })
          .catch(() => {});
      } catch {
        // Silent degradation
      }
    }
  }

  _decodeKey(key) {
    if (this.decodedBuffers.has(key) || this.decodingKeys.has(key)) return;
    const raw = this.rawBuffers.get(key);
    const ctx = this._ensureContext();
    if (!raw || !ctx) return;

    this.decodingKeys.add(key);
    decodeAudio(ctx, raw)
      .then((audioBuffer) => {
        this.decodingKeys.delete(key);
        if (!audioBuffer) return;
        this.decodedBuffers.set(key, audioBuffer);
        this.rawBuffers.delete(key);
        if (this._unlocked) {
          this._maybeStartLoops();
        }
      })
      .catch(() => {
        this.decodingKeys.delete(key);
      });
  }

  _decodeAllPending() {
    for (const key of this.rawBuffers.keys()) {
      this._decodeKey(key);
    }
  }

  _bindUnlockEvents() {
    if (typeof document === 'undefined') return;
    this._boundUnlock = () => {
      this.unlock();
    };
    const opts = { capture: true, passive: true };
    document.addEventListener('pointerdown', this._boundUnlock, opts);
    document.addEventListener('touchend', this._boundUnlock, opts);
    document.addEventListener('click', this._boundUnlock, opts);
  }

  _unbindUnlockEvents() {
    if (typeof document === 'undefined' || !this._boundUnlock) return;
    const opts = { capture: true };
    document.removeEventListener('pointerdown', this._boundUnlock, opts);
    document.removeEventListener('touchend', this._boundUnlock, opts);
    document.removeEventListener('click', this._boundUnlock, opts);
    this._boundUnlock = null;
  }

  _bindLifecycleEvents() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this._pageHidden = Boolean(document.hidden);
        if (this._pageHidden) {
          this._suspendContext();
        } else if (this._unlocked && !this._muted) {
          this._resumeContext();
        }
      });
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => {
        this._pageHidden = true;
        this._suspendContext();
      });
      window.addEventListener('pageshow', () => {
        this._pageHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;
        if (this._unlocked && !this._muted && !this._pageHidden) {
          this._resumeContext();
        }
      });
    }
  }

  _suspendContext() {
    try {
      if (this.ctx && this.ctx.state === 'running' && typeof this.ctx.suspend === 'function') {
        this.ctx.suspend().catch(() => {});
      }
    } catch {
      // Ignore
    }
  }

  _resumeContext() {
    try {
      if (this.ctx && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore
    }
  }

  unlock() {
    try {
      const ctx = this._ensureContext();
      if (!ctx) return;

      this._decodeAllPending();

      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(() => {});
      }

      // iOS Safari unlock: play a tiny silent 1-sample buffer inside the user gesture
      if (!this._unlocked) {
        try {
          const silent = ctx.createBuffer(1, 1, 22050);
          const src = ctx.createBufferSource();
          src.buffer = silent;
          src.connect(ctx.destination);
          src.start(0);
        } catch {
          // Ignore
        }
        this._unlocked = true;
        this._unbindUnlockEvents();
      }

      this._maybeStartLoops();
    } catch {
      // Silent degradation
    }
  }

  _startFadeInIfNeeded() {
    if (this.fadeStarted || !this.ctx || !this.loopFadeGain) return;
    this.fadeStarted = true;
    try {
      const now = this.ctx.currentTime;
      const g = this.loopFadeGain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(0.0001, now);
      g.linearRampToValueAtTime(1, now + 2.0);
    } catch {
      // Ignore
    }
  }

  _maybeStartLoops() {
    if (!this._unlocked || !this.ctx) return;

    try {
      const now = this.ctx.currentTime;

      // Start both music tracks simultaneously once both buffers are decoded
      if (!this.musicStarted) {
        const earlyBuf = this.decodedBuffers.get(MUSIC_EARLY_KEY);
        const aiBuf = this.decodedBuffers.get(MUSIC_AI_KEY);
        if (earlyBuf && aiBuf) {
          this.musicStarted = true;
          this._startFadeInIfNeeded();

          const earlySrc = this.ctx.createBufferSource();
          earlySrc.buffer = earlyBuf;
          earlySrc.loop = true;
          earlySrc.connect(this.earlyMusicGain);

          const aiSrc = this.ctx.createBufferSource();
          aiSrc.buffer = aiBuf;
          aiSrc.loop = true;
          aiSrc.connect(this.aiMusicGain);

          const startAt = now + 0.02;
          earlySrc.start(startAt);
          aiSrc.start(startAt);
          this.earlySource = earlySrc;
          this.aiSource = aiSrc;
        }
      }

      // Start valley ambience loop once decoded
      if (!this.ambienceStarted) {
        const ambBuf = this.decodedBuffers.get(AMBIENCE_KEY);
        if (ambBuf) {
          this.ambienceStarted = true;
          this._startFadeInIfNeeded();

          const ambSrc = this.ctx.createBufferSource();
          ambSrc.buffer = ambBuf;
          ambSrc.loop = true;
          ambSrc.connect(this.ambienceGain);
          ambSrc.start(now + 0.02);
          this.ambienceSource = ambSrc;
        }
      }
    } catch {
      // Silent degradation
    }
  }

  updateMix(state, swoopT = 0) {
    try {
      const nextBlend = computeAiBlend(state);
      const nextStreet = clamp01(typeof swoopT === 'number' ? swoopT : 0);
      this._aiBlend = +nextBlend.toFixed(4);
      this._streetMix = +nextStreet.toFixed(4);

      if (!this.ctx || !this.earlyMusicGain || !this.aiMusicGain || !this.musicBusGain || !this.ambienceGain) {
        return;
      }

      const now = this.ctx.currentTime;
      const earlyTarget = Math.cos(nextBlend * Math.PI * 0.5);
      const aiTarget = Math.sin(nextBlend * Math.PI * 0.5);

      // Smooth 3-6s crossfade (tau = 1.5s -> ~4.5s to 95%)
      this.earlyMusicGain.gain.setTargetAtTime(earlyTarget, now, 1.5);
      this.aiMusicGain.gain.setTargetAtTime(aiTarget, now, 1.5);

      // Smooth street-view modulation (tau = 0.22s matches the 0.7s camera swoop)
      this.musicBusGain.gain.setTargetAtTime(this._targetMusicBusGain(), now, 0.22);
      this.ambienceGain.gain.setTargetAtTime(this._targetAmbienceGain(), now, 0.22);
    } catch {
      // Silent degradation
    }
  }

  setMuted(muted, { playUnmuteTap = false } = {}) {
    const nextMuted = Boolean(muted);
    const wasMuted = this._muted;
    this._muted = nextMuted;
    writeStoredMuted(nextMuted);

    try {
      if (!nextMuted) {
        this.unlock();
        if (!this._pageHidden) {
          this._resumeContext();
        }
      }
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.setTargetAtTime(nextMuted ? 0 : 1, now, 0.025);
      }
    } catch {
      // Silent degradation
    }

    this._notifyMuteChange();

    if (playUnmuteTap && wasMuted && !nextMuted) {
      this.playSfx('sfx-ui-tap', { volume: 0.55 });
    }
    return this._muted;
  }

  toggleMute() {
    this.unlock();
    return this.setMuted(!this._muted, { playUnmuteTap: true });
  }

  playSfx(name, { volume = 1, cooldownMs = 0 } = {}) {
    try {
      if (!name || !AUDIO_FILES[name]) return false;

      if (cooldownMs > 0) {
        const nowMs = performance.now();
        const prev = this.sfxCooldowns.get(name) || 0;
        if (nowMs - prev < cooldownMs) return false;
        this.sfxCooldowns.set(name, nowMs);
      }

      if (this._muted || !this._unlocked) return false;

      this._lastSfx = name;

      const ctx = this.ctx;
      const buf = this.decodedBuffers.get(name);
      if (!ctx || !buf || !this.sfxBusGain) return false;

      if (ctx.state === 'suspended' && !this._pageHidden) {
        ctx.resume().catch(() => {});
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const gainNode = ctx.createGain();
      const clampedVol = Math.max(0, Math.min(1.5, Number(volume) || 1));
      gainNode.gain.setValueAtTime(clampedVol, ctx.currentTime);

      src.connect(gainNode);
      gainNode.connect(this.sfxBusGain);
      src.start(0);
      return true;
    } catch {
      return false;
    }
  }
}

export const soundManager = new SoundManager();
