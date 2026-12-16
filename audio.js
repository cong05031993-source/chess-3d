// audio.js
// Âm thanh tạo hoàn toàn bằng code (WebAudio), không cần file âm thanh:
//  - Hiệu ứng: chọn quân, đi quân, ăn quân, nhập thành, phong cấp, chiếu, thắng / thua / hòa, bấm nút.
//  - Nhạc nền: giai điệu dịu nhẹ tự sinh (hợp âm Am - F - C - G kèm vài nốt gảy có vang).
// Trình duyệt chỉ cho phát âm thanh sau khi người dùng bấm vào trang, nên cần gọi unlock() ở lần bấm đầu tiên.

const CHORDS = [
  { pad: [110, 130.81, 164.81, 220], notes: [440, 523.25, 659.25, 880, 329.63] }, // Am
  { pad: [87.31, 110, 130.81, 174.61], notes: [440, 523.25, 698.46, 880, 349.23] }, // F
  { pad: [130.81, 164.81, 196, 261.63], notes: [392, 523.25, 659.25, 784, 329.63] }, // C
  { pad: [98, 123.47, 146.83, 196], notes: [392, 493.88, 587.33, 783.99, 329.63] }, // G
];
const CHORD_SECONDS = 6;

export class AudioManager {
  /** prefs: { musicOn, musicVol, sfxOn, sfxVol } (đọc trực tiếp, nên đổi prefs rồi gọi apply()) */
  constructor(prefs) {
    this.prefs = prefs;
    this.ctx = null;
    this.musicBus = null;
    this.timer = null;
    this.chordIndex = 0;
    this.nextChord = 0;
    this.nextNote = 0;
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend();
      else this.ctx.resume();
    });
  }

  /** Gọi trong lần bấm đầu tiên của người dùng. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain();
      this.master.gain.value = 0.9;
      const comp = c.createDynamicsCompressor();
      this.master.connect(comp).connect(c.destination);
      this.sfxBus = c.createGain();
      this.sfxBus.connect(this.master);
      // Nhiễu trắng dùng cho tiếng "cộc" của quân gỗ
      const len = c.sampleRate * 0.5;
      this.noise = c.createBuffer(1, len, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.apply();
  }

  /** Áp dụng lại cài đặt (bật/tắt, âm lượng). */
  apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const p = this.prefs;
    this.sfxBus.gain.setTargetAtTime(p.sfxOn ? p.sfxVol : 0, t, 0.05);
    if (p.musicOn && p.musicVol > 0) {
      this.startMusic();
      this.musicBus.gain.setTargetAtTime(p.musicVol * 0.5, t, 0.1);
    } else this.stopMusic();
  }

  /* ---------------- Công cụ phát âm ---------------- */

  tone(freq, start, dur, { type = 'sine', gain = 0.2, slideTo = null, attack = 0.005, bus = this.sfxBus } = {}) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(gain, start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(bus);
    o.start(start);
    o.stop(start + dur + 0.05);
  }

  burst(start, dur, freq, q, gain) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(start);
    src.stop(start + dur + 0.05);
  }

  /* ---------------- Hiệu ứng ---------------- */

  play(name) {
    if (!this.ctx || !this.prefs.sfxOn || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.01;
    switch (name) {
      case 'move': this.knock(t, 1); break;
      case 'capture':
        this.knock(t, 1.3);
        this.burst(t + 0.04, 0.12, 650, 0.8, 0.45);
        break;
      case 'castle': this.knock(t, 1); this.knock(t + 0.14, 0.9); break;
      case 'select': this.tone(880, t, 0.06, { type: 'triangle', gain: 0.08 }); break;
      case 'ui': this.tone(700, t, 0.05, { type: 'triangle', gain: 0.07 }); break;
      case 'error': this.tone(150, t, 0.14, { type: 'sawtooth', gain: 0.07, slideTo: 100 }); break;
      case 'check':
        this.tone(880, t, 0.16, { type: 'triangle', gain: 0.14 });
        this.tone(660, t + 0.15, 0.22, { type: 'triangle', gain: 0.14 });
        break;
      case 'promote':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, t + i * 0.07, 0.3, { gain: 0.12 }));
        break;
      case 'win':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this.tone(f, t + i * 0.14, 0.9, { gain: 0.14 });
          this.tone(f * 2, t + i * 0.14, 0.6, { type: 'triangle', gain: 0.04 });
        });
        [523.25, 659.25, 783.99].forEach((f) => this.tone(f, t + 0.6, 1.4, { gain: 0.09 }));
        break;
      case 'lose':
        [392, 349.23, 311.13, 261.63].forEach((f, i) => this.tone(f, t + i * 0.22, 0.6, { type: 'triangle', gain: 0.13 }));
        break;
      case 'draw':
        [440, 392].forEach((f, i) => this.tone(f, t + i * 0.25, 0.7, { type: 'triangle', gain: 0.12 }));
        break;
      default: break;
    }
  }

  /** Tiếng quân gỗ đặt xuống bàn: một cú "cộc" ngắn kèm tiếng trầm. */
  knock(t, power) {
    this.burst(t, 0.07, 1500, 1.3, 0.55 * power);
    this.tone(160, t, 0.1, { gain: 0.4 * power, slideTo: 90 });
  }

  /* ---------------- Nhạc nền ---------------- */

  startMusic() {
    if (this.timer || !this.ctx) return;
    const c = this.ctx;
    // Mỗi lần bật tạo một "bus" riêng để tắt dứt khoát, không còn nốt cũ vang lại
    const bus = (this.musicBus = c.createGain());
    bus.gain.value = 0;
    bus.connect(this.master);
    const echo = c.createDelay(1);
    echo.delayTime.value = 0.42;
    const fb = c.createGain();
    fb.gain.value = 0.35;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    echo.connect(lp).connect(fb).connect(echo);
    lp.connect(bus);
    this.echo = echo;
    this.chordIndex = 0;
    this.nextChord = c.currentTime + 0.2;
    this.nextNote = c.currentTime + 1.5;
    this.scheduleMusic();
    this.timer = setInterval(() => this.scheduleMusic(), 300);
  }

  stopMusic() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    const bus = this.musicBus;
    if (bus) {
      bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      setTimeout(() => { try { bus.disconnect(); } catch { /* đã ngắt */ } }, 1200);
    }
    this.musicBus = null;
  }

  scheduleMusic() {
    const c = this.ctx;
    const horizon = c.currentTime + 1.5;
    while (this.nextChord < horizon) {
      this.pad(CHORDS[this.chordIndex % CHORDS.length], this.nextChord);
      this.nextChord += CHORD_SECONDS;
      this.chordIndex++;
    }
    while (this.nextNote < horizon) {
      const chord = CHORDS[(this.chordIndex - 1 + CHORDS.length) % CHORDS.length];
      if (Math.random() < 0.65) this.pluck(chord.notes[Math.floor(Math.random() * chord.notes.length)], this.nextNote);
      this.nextNote += [0.75, 1.5, 1.5, 2.25][Math.floor(Math.random() * 4)];
    }
  }

  pad(chord, t) {
    const c = this.ctx;
    const bus = this.musicBus;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.connect(bus);
    for (const f of chord.pad) {
      for (const detune of [-4, 4]) {
        const o = c.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        o.detune.value = detune;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.045, t + 2);
        g.gain.setValueAtTime(0.045, t + CHORD_SECONDS - 1);
        g.gain.exponentialRampToValueAtTime(0.0001, t + CHORD_SECONDS + 2.5);
        o.connect(g).connect(lp);
        o.start(t);
        o.stop(t + CHORD_SECONDS + 2.6);
      }
    }
  }

  pluck(freq, t) {
    const c = this.ctx;
    const bus = this.musicBus;
    if (!bus) return;
    const o1 = c.createOscillator();
    const o2 = c.createOscillator();
    o1.type = 'sine';
    o2.type = 'triangle';
    o1.frequency.value = freq;
    o2.frequency.value = freq * 2;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    const g2 = c.createGain();
    g2.gain.value = 0.25;
    o1.connect(g);
    o2.connect(g2).connect(g);
    g.connect(bus);
    g.connect(this.echo);
    o1.start(t); o2.start(t);
    o1.stop(t + 1.9); o2.stop(t + 1.9);
  }
}
