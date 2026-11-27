export class AudioEngine {
  constructor() {
    this.context = null;
    this.master = null;
    this.enabled = true;
    this.noiseBuffer = null;
    this.ambienceStarted = false;
    this.lastBallAt = 0;
  }

  init() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      this.enabled = false;
      return;
    }

    this.context = new AudioContextClass();
    this.master = this.context.createGain();
    this.master.gain.value = this.enabled ? 0.62 : 0;
    const compressor = this.context.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 22;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.18;
    this.master.connect(compressor).connect(this.context.destination);

    const length = Math.floor(this.context.sampleRate * 0.4);
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    let previous = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      previous = previous * 0.76 + white * 0.24;
      data[i] = previous * 1.7;
    }
    this.noiseBuffer = buffer;
    this.#startAmbience();
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!this.context) return;
    const now = this.context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(enabled ? 0.62 : 0, now, 0.03);
    if (enabled && this.context.state === 'suspended') this.context.resume();
  }

  #startAmbience() {
    if (!this.context || this.ambienceStarted) return;
    this.ambienceStarted = true;
    const ctx = this.context;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 360;
    const gain = ctx.createGain();
    gain.gain.value = 0.012;
    noise.connect(filter).connect(gain).connect(this.master);
    noise.start();

    const hum = ctx.createOscillator();
    hum.type = 'sine';
    hum.frequency.value = 48;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.005;
    hum.connect(humGain).connect(this.master);
    hum.start();
  }

  #noiseBurst({ duration, frequency, gain, type = 'lowpass', playbackRate = 1 }) {
    if (!this.context || !this.enabled) return;
    const ctx = this.context;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.playbackRate.value = playbackRate;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, now);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(envelope).connect(this.master);
    source.start(now, Math.random() * 0.08);
    source.stop(now + duration + 0.02);
  }

  #tone({ frequency, endFrequency = frequency, duration, gain, type = 'sine', delay = 0 }) {
    if (!this.context || !this.enabled) return;
    const ctx = this.context;
    const now = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + 0.006);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(envelope).connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.03);
  }

  strike(power) {
    const intensity = 0.05 + power * 0.09;
    this.#noiseBurst({
      duration: 0.07,
      frequency: 950 + power * 650,
      gain: intensity,
      type: 'bandpass',
      playbackRate: 1.2,
    });
    this.#tone({
      frequency: 150 - power * 25,
      endFrequency: 72,
      duration: 0.09,
      gain: 0.035 + power * 0.045,
      type: 'triangle',
    });
  }

  ball(speed) {
    if (!this.context || !this.enabled) return;
    const now = this.context.currentTime;
    if (now - this.lastBallAt < 0.018) return;
    this.lastBallAt = now;
    const intensity = Math.min(0.09, 0.012 + speed * 0.018);
    const random = Math.random();
    this.#noiseBurst({
      duration: 0.035,
      frequency: 2100 + random * 1700,
      gain: intensity * 0.7,
      type: 'highpass',
      playbackRate: 1.6,
    });
    this.#tone({
      frequency: 1550 + random * 1250,
      endFrequency: 900 + random * 500,
      duration: 0.045,
      gain: intensity,
      type: 'sine',
    });
    this.#tone({
      frequency: 420 + random * 240,
      endFrequency: 260,
      duration: 0.07,
      gain: intensity * 0.4,
      type: 'triangle',
    });
  }

  rail(speed) {
    const intensity = Math.min(0.075, 0.01 + speed * 0.014);
    this.#noiseBurst({
      duration: 0.1,
      frequency: 280,
      gain: intensity,
      type: 'lowpass',
      playbackRate: 0.8,
    });
    this.#tone({
      frequency: 126,
      endFrequency: 58,
      duration: 0.1,
      gain: intensity * 0.65,
      type: 'sine',
    });
  }

  pocket() {
    this.#noiseBurst({
      duration: 0.22,
      frequency: 720,
      gain: 0.055,
      type: 'lowpass',
      playbackRate: 0.7,
    });
    this.#tone({
      frequency: 175,
      endFrequency: 48,
      duration: 0.27,
      gain: 0.07,
      type: 'triangle',
    });
    this.#tone({
      frequency: 90,
      endFrequency: 42,
      duration: 0.34,
      gain: 0.04,
      type: 'sine',
      delay: 0.04,
    });
  }

  ballInHand() {
    this.#tone({ frequency: 360, endFrequency: 460, duration: 0.12, gain: 0.025, type: 'sine' });
  }

  turnChange() {
    this.#tone({ frequency: 330, endFrequency: 330, duration: 0.16, gain: 0.018, type: 'sine' });
    this.#tone({
      frequency: 495,
      endFrequency: 495,
      duration: 0.18,
      gain: 0.013,
      type: 'sine',
      delay: 0.08,
    });
  }

  foul() {
    this.#tone({ frequency: 210, endFrequency: 150, duration: 0.22, gain: 0.035, type: 'triangle' });
    this.#tone({
      frequency: 165,
      endFrequency: 112,
      duration: 0.28,
      gain: 0.025,
      type: 'sine',
      delay: 0.09,
    });
  }

  win() {
    const notes = [392, 523.25, 659.25, 783.99];
    notes.forEach((frequency, index) => {
      this.#tone({
        frequency,
        endFrequency: frequency,
        duration: 0.5,
        gain: 0.025,
        type: 'sine',
        delay: index * 0.12,
      });
    });
  }

  ui() {
    this.#tone({ frequency: 780, endFrequency: 620, duration: 0.055, gain: 0.012, type: 'sine' });
  }
}
