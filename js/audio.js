'use strict';
// 모든 소리는 Web Audio로 즉석에서 만든다. 음원 파일 없음.
const Sound = {
  ctx: null, sfxVol: 0.8, musVol: 0.35, listener: { x: 0, y: 0, z: 0, yaw: 0 }, last: {},

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = (this.ctx = new AC());
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(comp); this.mus = c.createGain(); this.mus.connect(comp);
    this.volumes();
    const n = c.sampleRate, b = c.createBuffer(1, n, n), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = b; this.nextBeat = c.currentTime + 0.2; this.beat = 0;
    setInterval(() => this.music(), 120);
  },
  volumes() { if (this.ctx) { this.sfx.gain.value = this.sfxVol; this.mus.gain.value = this.musVol * 0.5; } },

  tone(out, type, f0, f1, dur, vol, at = 0, curve = 0.01) {
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(curve, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(out, type, f0, f1, q, dur, vol, at = 0) {
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  },

  // pos가 있으면 거리와 방향에 따라 들린다
  play(name, pos, vol = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || !BANK[name]) return;
    const now = this.ctx.currentTime; if (now - (this.last[name] || -1) < 0.018) return; this.last[name] = now;
    const g = this.ctx.createGain(); let out = g;
    if (pos) {
      const L = this.listener, dx = pos.x - L.x, dz = pos.z - L.z, d = hyp(dx, pos.y - L.y, dz);
      vol *= 1 / (1 + (d / 9) ** 1.6); if (vol < 0.015) return;
      const p = this.ctx.createStereoPanner(); p.pan.value = d > 0.5 ? clamp((dx * Math.cos(L.yaw) - dz * Math.sin(L.yaw)) / d, -1, 1) * 0.75 : 0;
      g.connect(p); p.connect(this.sfx);
    } else g.connect(this.sfx);
    g.gain.value = vol; BANK[name](this, out, 0.94 + Math.random() * 0.12);
  },

  // 오르골 느낌의 자작 배경음악: 8마디 화음 위에 짧은 선율
  music() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, step = 60 / 116 / 2;
    if (this.nextBeat < c.currentTime - 1) this.nextBeat = c.currentTime + 0.05;
    while (this.nextBeat < c.currentTime + 0.3) {
      const i = this.beat % 64, bar = i >> 3, s = i & 7, at = this.nextBeat - c.currentTime, N = (m) => 440 * 2 ** ((m - 69) / 12);
      if (this.musVol > 0) {
        const root = [53, 57, 58, 55, 53, 50, 55, 48][bar], minor = [0, 1, 0, 1, 0, 1, 0, 0][bar];
        if (s === 0 || s === 5) this.tone(this.mus, 'triangle', N(root - 12), N(root - 12), 0.32, 0.3, at);
        if (s === 2 || s === 6) for (const k of [0, minor ? 3 : 4, 7]) this.tone(this.mus, 'sine', N(root + 12 + k), N(root + 12 + k), 0.16, 0.055, at);
        const mel = [77, 0, 81, 0, 84, 82, 81, 0, 79, 0, 76, 0, 79, 0, 0, 0, 82, 0, 81, 79, 77, 0, 74, 0, 79, 0, 77, 0, 74, 0, 0, 0, 77, 0, 77, 81, 86, 0, 84, 0, 81, 0, 77, 0, 74, 0, 77, 0, 79, 81, 82, 0, 79, 0, 74, 0, 76, 0, 79, 0, 72, 0, 0, 0][i];
        if (mel) { this.tone(this.mus, 'sine', N(mel), N(mel), 0.5, 0.13, at, 0.004); this.tone(this.mus, 'sine', N(mel + 24), N(mel + 24), 0.14, 0.025, at, 0.002); }
        if (s % 2 === 1) this.noise(this.mus, 'highpass', 7000, 7000, 0.7, 0.03, 0.035, at);
      }
      this.nextBeat += step; this.beat++;
    }
  },
};

const BANK = {
  pop: (S, o, r) => { S.tone(o, 'triangle', 620 * r, 190, 0.07, 0.35); S.noise(o, 'bandpass', 2400, 900, 1.2, 0.05, 0.25); },
  tick: (S, o, r) => { S.tone(o, 'square', 900 * r, 300, 0.05, 0.13); S.noise(o, 'bandpass', 3200, 1400, 1.5, 0.06, 0.3); },
  pea: (S, o, r) => { S.tone(o, 'sine', 880 * r, 240, 0.09, 0.45); S.noise(o, 'highpass', 3000, 2000, 0.7, 0.03, 0.18); },
  staple: (S, o, r) => { S.noise(o, 'bandpass', 4200 * r, 2600, 3, 0.03, 0.5); S.tone(o, 'square', 340 * r, 160, 0.03, 0.1); },
  cap: (S, o, r) => { S.noise(o, 'lowpass', 5000, 400, 0.8, 0.16, 0.6); S.tone(o, 'triangle', 420 * r, 90, 0.14, 0.4); S.tone(o, 'sine', 2300, 1900, 0.2, 0.07); },
  boomSmall: (S, o, r) => { S.noise(o, 'lowpass', 3600, 260, 0.7, 0.24, 0.85); S.tone(o, 'sine', 210 * r, 55, 0.2, 0.5); for (let i = 0; i < 4; i++) S.tone(o, 'triangle', 700 + Math.random() * 700, 300, 0.04, 0.12, 0.04 + i * 0.035); },
  twang: (S, o, r) => { S.tone(o, 'sawtooth', 190 * r, 120, 0.28, 0.16); S.tone(o, 'triangle', 760 * r, 180, 0.2, 0.36); S.noise(o, 'highpass', 2500, 5000, 0.7, 0.07, 0.3); },
  thump: (S, o, r) => { S.tone(o, 'sine', 260 * r, 60, 0.24, 0.65); S.noise(o, 'bandpass', 900, 300, 0.9, 0.28, 0.4); },
  putt: (S, o, r) => { S.tone(o, 'square', 230 * r, 120, 0.04, 0.12); S.noise(o, 'bandpass', 1800 * r, 900, 1.2, 0.035, 0.25); },
  spray: (S, o, r) => S.noise(o, 'bandpass', 3800 * r, 2300, 0.8, 0.1, 0.2),
  ice: (S, o, r) => { S.tone(o, 'sine', 1500 * r, 700, 0.12, 0.2); S.tone(o, 'triangle', 330, 110, 0.14, 0.35); },
  bubble: (S, o, r) => S.tone(o, 'sine', 420 * r, 980 * r, 0.1, 0.32),
  beam: (S, o, r) => { const f = [523, 587, 659, 784, 880][(Math.random() * 5) | 0]; S.tone(o, 'sine', f * 2, f * 2.02, 0.14, 0.1); S.tone(o, 'triangle', f * r, f, 0.1, 0.09); },
  zap: (S, o, r) => { for (let i = 0; i < 5; i++) S.tone(o, 'sawtooth', (1500 - i * 230) * r, 240, 0.05, 0.12, i * 0.022); S.noise(o, 'highpass', 2600, 900, 0.8, 0.22, 0.5); S.tone(o, 'sine', 160, 50, 0.26, 0.4, 0.02); },
  whistle: (S, o, r) => { S.tone(o, 'sine', 620 * r, 1750 * r, 0.4, 0.2); S.noise(o, 'bandpass', 900, 2600, 1.4, 0.3, 0.3); S.tone(o, 'sine', 220, 70, 0.16, 0.45); },
  firework: (S, o, r) => { S.noise(o, 'lowpass', 2600, 130, 0.6, 0.5, 0.9); S.tone(o, 'sine', 170 * r, 40, 0.4, 0.65); for (let i = 0; i < 12; i++) S.noise(o, 'bandpass', 3200 + Math.random() * 3500, 2500, 5, 0.03, 0.3, 0.16 + Math.random() * 0.5); },
  star: (S, o, r) => { S.tone(o, 'triangle', 1175 * r, 1760 * r, 0.09, 0.24); S.tone(o, 'sine', 2350 * r, 2600, 0.12, 0.1, 0.03); },
  saber: (S, o, r) => { S.tone(o, 'triangle', 210 * r, 460, 0.12, 0.3); S.tone(o, 'triangle', 460 * r, 170, 0.16, 0.26, 0.1); S.noise(o, 'bandpass', 1300, 3600, 1.1, 0.2, 0.24); },
  wind: (S, o) => { S.noise(o, 'bandpass', 380, 1100, 1.6, 0.9, 0.55); S.noise(o, 'bandpass', 900, 420, 1.6, 0.9, 0.45, 0.7); },
  fall: (S, o, r) => { S.tone(o, 'sine', 2100 * r, 500, 0.55, 0.13); S.tone(o, 'triangle', 1400 * r, 380, 0.55, 0.08); },
  place: (S, o, r) => { S.tone(o, 'triangle', 330 * r, 190, 0.07, 0.42); S.noise(o, 'bandpass', 1500, 800, 1.2, 0.05, 0.35); },
  crack: (S, o, r) => { S.noise(o, 'bandpass', 1300 * r, 480, 0.9, 0.12, 0.55); S.tone(o, 'triangle', 240 * r, 110, 0.08, 0.26); },
  boom: (S, o, r) => { S.noise(o, 'lowpass', 2200, 110, 0.6, 0.6, 1); S.tone(o, 'sine', 150 * r, 34, 0.5, 0.8); },
  squeak: (S, o, r) => { S.tone(o, 'square', 720 * r, 1300 * r, 0.06, 0.13); S.tone(o, 'square', 1250 * r, 620, 0.12, 0.13, 0.06); },
  swish: (S, o, r) => S.noise(o, 'bandpass', 900 * r, 3200, 1.1, 0.14, 0.38),
  clang: (S, o, r) => { for (const [f, v] of [[523, 0.2], [1318, 0.14], [2093, 0.09], [2870, 0.05]]) S.tone(o, 'triangle', f * r, f * r * 0.99, 0.42, v); },
  splat: (S, o, r) => { S.noise(o, 'lowpass', 1500 * r, 300, 2, 0.12, 0.4); S.tone(o, 'sine', 300 * r, 110, 0.09, 0.2); },
  bounce: (S, o, r) => S.tone(o, 'sine', 210 * r, 420 * r, 0.1, 0.4),
  spring: (S, o, r) => { S.tone(o, 'triangle', 220 * r, 900, 0.3, 0.4); S.tone(o, 'sine', 330, 1300, 0.26, 0.2, 0.03); },
  puff: (S, o) => S.noise(o, 'lowpass', 900, 220, 0.5, 0.5, 0.6),
  glitter: (S, o) => { for (let i = 0; i < 9; i++) S.tone(o, 'sine', 1400 + Math.random() * 2200, 1200, 0.22, 0.09, i * 0.028); S.noise(o, 'highpass', 3000, 6000, 0.7, 0.2, 0.3); },
  heal: (S, o) => [523, 659, 784].forEach((f, i) => S.tone(o, 'sine', f, f, 0.22, 0.24, i * 0.08)),
  hook: (S, o) => { S.tone(o, 'triangle', 300, 1100, 0.16, 0.3); S.noise(o, 'bandpass', 700, 300, 2, 0.1, 0.5, 0.05); },
  reload: (S, o, r) => { S.noise(o, 'bandpass', 2600 * r, 1700, 4, 0.045, 0.4); S.noise(o, 'bandpass', 1500, 2700, 4, 0.05, 0.4, 0.13); },
  ready: (S, o) => { S.noise(o, 'bandpass', 3200, 2200, 4, 0.04, 0.35); S.tone(o, 'triangle', 640, 860, 0.06, 0.16); },
  empty: (S, o) => S.noise(o, 'bandpass', 2200, 1800, 6, 0.03, 0.3),
  swap: (S, o, r) => S.noise(o, 'bandpass', 1300 * r, 2200, 1.4, 0.07, 0.22),
  jump: (S, o, r) => S.tone(o, 'sine', 260 * r, 460, 0.11, 0.16),
  land: (S, o, r) => S.tone(o, 'sine', 150 * r, 70, 0.09, 0.26),
  slide: (S, o) => S.noise(o, 'bandpass', 1500, 500, 0.7, 0.42, 0.3),
  step: (S, o, r) => S.tone(o, 'triangle', 190 * r, 110, 0.04, 0.08),
  hit: (S, o, r) => S.tone(o, 'triangle', 1050 * r, 1300, 0.05, 0.3),
  crit: (S, o) => { S.tone(o, 'triangle', 1500, 2100, 0.07, 0.34); S.tone(o, 'sine', 2600, 2900, 0.1, 0.14, 0.03); },
  hurt: (S, o, r) => S.tone(o, 'triangle', 330 * r, 150, 0.13, 0.4),
  ko: (S, o) => { [659, 880, 1175].forEach((f, i) => S.tone(o, 'triangle', f, f, 0.16, 0.26, i * 0.06)); },
  unwind: (S, o) => { for (let i = 0; i < 9; i++) S.tone(o, 'square', 520 - i * 38, 300 - i * 20, 0.04, 0.09, i * (0.035 + i * 0.004)); },
  count: (S, o) => S.tone(o, 'triangle', 523, 523, 0.16, 0.36),
  go: (S, o) => { S.tone(o, 'triangle', 1046, 1046, 0.42, 0.36); S.tone(o, 'sine', 1568, 1568, 0.42, 0.18); },
  round: (S, o) => [523, 659, 784, 1046].forEach((f, i) => S.tone(o, 'triangle', f, f, 0.24, 0.28, i * 0.09)),
  lose: (S, o) => [523, 466, 392].forEach((f, i) => S.tone(o, 'triangle', f, f, 0.28, 0.24, i * 0.15)),
  win: (S, o) => [523, 523, 784, 659, 784, 1046].forEach((f, i) => { S.tone(o, 'triangle', f, f, 0.32, 0.28, i * 0.12); S.tone(o, 'sine', f / 2, f / 2, 0.32, 0.18, i * 0.12); }),
  click: (S, o, r) => S.tone(o, 'triangle', 640 * r, 860, 0.05, 0.22),
  buy: (S, o) => [784, 988, 1318].forEach((f, i) => S.tone(o, 'triangle', f, f, 0.18, 0.26, i * 0.07)),
  no: (S, o) => S.tone(o, 'triangle', 220, 170, 0.16, 0.3),
};
