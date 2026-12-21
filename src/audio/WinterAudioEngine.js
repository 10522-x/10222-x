/**
 * Zero-dependency Web Audio API procedural winter celesta / music-box & wind-chime synthesizer.
 * Respects browser autoplay policy and fades smoothly on user gesture.
 */
export class WinterAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.delayNode = null;
    this.feedbackGain = null;
    this.enabled = false;
    this.stepTimer = null;
    this.noteIndex = 0;
    this.noiseBuffer = null;
    this.lastScratchMs = 0;

    // Gentle D-major / Lydian winter music-box phrase (Hz)
    this.melody = [
      587.33, // D5
      739.99, // F#5
      880.0,  // A5
      1174.66,// D6
      1108.73,// C#6
      880.0,  // A5
      739.99, // F#5
      659.25, // E5
      587.33, // D5
      659.25, // E5
      739.99, // F#5
      987.77, // B5
      880.0,  // A5
      739.99, // F#5
      659.25, // E5
      null    // delicate breath rest
    ];

    this.bassPad = [293.66, 246.94, 220.0, 196.0]; // D4, B3, A3, G3
  }

  _ensureContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0001;

    // Subtle crystalline echo tail for music-box hall warmth
    this.delayNode = this.ctx.createDelay(1.2);
    this.delayNode.delayTime.value = 0.42;

    this.feedbackGain = this.ctx.createGain();
    this.feedbackGain.gain.value = 0.34;

    const wetFilter = this.ctx.createBiquadFilter();
    wetFilter.type = 'lowpass';
    wetFilter.frequency.value = 2600;

    this.delayNode.connect(wetFilter);
    wetFilter.connect(this.feedbackGain);
    this.feedbackGain.connect(this.delayNode);
    wetFilter.connect(this.masterGain);

    this.masterGain.connect(this.ctx.destination);
  }

  toggle() {
    if (this.enabled) {
      this.disable();
      return false;
    }
    this.enable();
    return true;
  }

  enable() {
    this._ensureContext();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    this.enabled = true;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.32, now, 0.35);

    if (!this.stepTimer) {
      this._scheduleNextNote();
    }
  }

  disable() {
    this.enabled = false;
    if (this.stepTimer) {
      clearTimeout(this.stepTimer);
      this.stepTimer = null;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.22);
    }
  }

  _scheduleNextNote() {
    if (!this.enabled) return;
    const freq = this.melody[this.noteIndex % this.melody.length];
    if (freq) {
      this._playCelestaNote(freq, 0.14, 1.9);
    }
    if (this.noteIndex % 4 === 0) {
      const bass = this.bassPad[Math.floor(this.noteIndex / 4) % this.bassPad.length];
      this._playWarmPad(bass, 0.055, 3.6);
    }
    this.noteIndex++;
    // Slightly organic rubato timing
    const intervalMs = 690 + (this.noteIndex % 3 === 0 ? 110 : 0);
    this.stepTimer = setTimeout(() => this._scheduleNextNote(), intervalMs);
  }

  _playCelestaNote(freq, volume = 0.14, duration = 1.8) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const overtoneGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    // Delicate bell shimmer harmonic
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.0, now);
    overtoneGain.gain.setValueAtTime(volume * 0.22, now);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.45);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.016);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);

    gain.connect(this.masterGain);
    gain.connect(this.delayNode);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + duration + 0.05);
    overtone.stop(now + duration + 0.05);
  }

  _playWarmPad(freq, volume = 0.05, duration = 3.4) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  /**
   * Soft wind-chime arpeggio when morphing between Tree and Nebula.
   */
  playMorphChime(toNebula) {
    if (!this.enabled || !this.ctx) return;
    const chord = toNebula
      ? [587.33, 739.99, 880.0, 1174.66, 1479.98]
      : [1318.51, 1174.66, 880.0, 739.99, 587.33];
    chord.forEach((f, idx) => {
      setTimeout(() => {
        if (this.enabled) this._playCelestaNote(f, 0.11, 1.5);
      }, idx * 72);
    });
  }

  /**
   * Delicate crystalline glass ping when pulling a photo close or dismissing it.
   */
  playPhotoChime(isOpening) {
    if (!this.enabled || !this.ctx) return;
    const base = isOpening ? 1174.66 : 880.0;
    const second = isOpening ? 1567.98 : 739.99;
    this._playCelestaNote(base, 0.11, 0.95);
    setTimeout(() => {
      if (this.enabled) this._playCelestaNote(second, 0.08, 1.15);
    }, 85);
  }

  _ensureNoiseBuffer() {
    if (this.noiseBuffer || !this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * 1.4);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft velvet snow-grain filtered noise
      last = last * 0.48 + white * 0.52;
      data[i] = last;
    }
    this.noiseBuffer = buffer;
  }

  /**
   * Subtle velvety powder-snow scraping whisper while carving strokes in the snow.
   */
  playSnowScratch(speed = 0.2) {
    if (!this.enabled || !this.ctx) return;
    const nowMs = performance.now();
    if (nowMs - this.lastScratchMs < 72) return;
    this.lastScratchMs = nowMs;

    this._ensureNoiseBuffer();
    if (!this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const clampedSpeed = Math.min(1, Math.max(0.05, speed * 2.4));
    filter.frequency.setValueAtTime(1450 + clampedSpeed * 950 + Math.random() * 260, now);
    filter.Q.setValueAtTime(1.65, now);

    const gain = this.ctx.createGain();
    const peak = 0.026 + clampedSpeed * 0.042;
    const dur = 0.095 + Math.random() * 0.045;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    const offset = Math.random() * Math.max(0.1, this.noiseBuffer.duration - 0.25);
    src.start(now, offset, dur + 0.02);
  }

  /**
   * Gentle winter breeze + crystalline shimmer when brushing fresh snow over writing ("拂雪重来").
   */
  playSnowClearChime() {
    if (!this.enabled || !this.ctx) return;
    this._ensureNoiseBuffer();
    if (this.noiseBuffer) {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, now);
      filter.frequency.exponentialRampToValueAtTime(2400, now + 0.55);
      filter.frequency.exponentialRampToValueAtTime(900, now + 1.15);
      filter.Q.setValueAtTime(1.2, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.075, now + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(now, 0, 1.25);
    }

    [880.0, 1174.66, 1318.51].forEach((f, idx) => {
      setTimeout(() => {
        if (this.enabled) this._playCelestaNote(f, 0.08, 1.3);
      }, idx * 110);
    });
  }

  dispose() {
    this.disable();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
