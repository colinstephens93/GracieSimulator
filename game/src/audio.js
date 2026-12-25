// Every sound in the pen is synthesised here, so there is nothing to download.
const now = (c) => c.currentTime;
const R = Math.random;

export class Sound {
  constructor() {
    this.on = true;
    this.ctx = null;
    this.birdIn = 2;
    this.vol = 1;
    this.note = 2;
  }

  /** Browsers only allow audio after a touch, so this is called from the first one. */
  unlock() {
    if (!this.ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      const c = (this.ctx = new C());
      this.out = c.createGain();
      this.out.gain.value = this.on ? 0.9 : 0;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -6; // only there to catch several sounds landing at once
      comp.knee.value = 4;
      comp.ratio.value = 12;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;
      this.out.connect(comp).connect(c.destination);
      // two seconds of noise is the raw material for breath, crunches, grass and wind
      const b = (this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
      // breeze
      const w = this.loop(), lp = this.filter('lowpass', 420, 0.4), g = c.createGain();
      g.gain.value = 0.026;
      const lfo = c.createOscillator(), lg = c.createGain();
      lfo.frequency.value = 0.09;
      lg.gain.value = 0.014;
      lfo.connect(lg).connect(g.gain);
      lfo.start();
      w.connect(lp).connect(g).connect(this.out);
      // panting
      const p = this.loop(), bp = this.filter('bandpass', 1500, 0.9), pg = (this.pantGain = c.createGain());
      this.pantTone = bp;
      pg.gain.value = 0;
      p.connect(bp).connect(pg).connect(this.out);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  toggle(on = !this.on) {
    this.on = on;
    if (this.ctx) this.out.gain.setTargetAtTime(on ? 0.9 : 0, now(this.ctx), 0.03);
    return on;
  }

  // ---------------------------------------------------------------- pieces
  filter(type, f, q = 1) {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }
  loop() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.start(0, R() * 1.5);
    return s;
  }
  env(g, t, a, peak, d) {
    peak = Math.max(peak * this.vol, 1e-4); // exponential ramps may never touch zero
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(peak * 0.05, 1e-5), t + a + d);
    g.gain.linearRampToValueAtTime(0, t + a + d + 0.04);
  }
  puff(t, { type = 'bandpass', f = 1000, f2 = f, q = 1, a = 0.005, d = 0.06, v = 0.1, pan = 0 }) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), b = this.filter(type, f, q);
    s.buffer = this.noise;
    b.frequency.setValueAtTime(f, t);
    b.frequency.exponentialRampToValueAtTime(f2, t + a + d);
    this.env(g, t, a, v, d);
    s.connect(b).connect(g);
    this.send(g, pan);
    s.start(t, R() * 1.6, a + d + 0.05);
  }
  tone(t, { type = 'sine', f = 440, f2 = f, a = 0.005, d = 0.1, v = 0.1, pan = 0, curve }) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (curve) curve.forEach(([dt, q]) => o.frequency.exponentialRampToValueAtTime(q, t + dt));
    else o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
    this.env(g, t, a, v, d);
    o.connect(g);
    this.send(g, pan);
    o.start(t);
    o.stop(t + a + d + 0.05);
    return o;
  }
  send(node, pan) {
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      node.connect(p).connect(this.out);
    } else node.connect(this.out);
  }
  get ready() { return this.on && this.ctx && this.ctx.state === 'running'; }

  // ---------------------------------------------------------------- Gracie
  bark(joy = 0.5) {
    if (!this.ready) return;
    const c = this.ctx, t = now(c) + 0.01, f = 330 + joy * 70 + R() * 40;
    const mix = c.createGain(), g = c.createGain(), sh = c.createWaveShaper();
    const cv = new Float32Array(257);
    for (let i = 0; i < 257; i++) cv[i] = Math.tanh(((i - 128) / 128) * 3.2);
    sh.curve = cv;
    for (const [type, k, v] of [['sawtooth', 1, 0.5], ['square', 0.5, 0.22]]) {
      const o = c.createOscillator(), og = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f * 0.72 * k, t);
      o.frequency.exponentialRampToValueAtTime(f * 1.45 * k, t + 0.035);
      o.frequency.exponentialRampToValueAtTime(f * 0.62 * k, t + 0.17);
      og.gain.value = v;
      o.connect(og).connect(mix);
      o.start(t);
      o.stop(t + 0.22);
    }
    const n = c.createBufferSource(), ng = c.createGain();
    n.buffer = this.noise;
    ng.gain.value = 0.35;
    n.connect(ng).connect(mix);
    n.start(t, R(), 0.2);
    mix.connect(sh);
    for (const [ff, q, v] of [[620, 3.2, 0.55], [1250, 4, 0.42], [2500, 5, 0.16]]) { // mouth shape
      const b = this.filter('bandpass', ff, q), bg = c.createGain();
      b.frequency.setValueAtTime(ff * 0.75, t);
      b.frequency.exponentialRampToValueAtTime(ff * 1.1, t + 0.05);
      b.frequency.exponentialRampToValueAtTime(ff * 0.7, t + 0.18);
      bg.gain.value = v;
      sh.connect(b).connect(bg).connect(g);
    }
    this.env(g, t, 0.012, 0.34, 0.19);
    g.connect(this.out);
  }
  pant(level, breath = 0) {
    if (!this.pantGain) return;
    const inn = breath > 0;
    this.pantGain.gain.setTargetAtTime(this.on ? level * (0.026 + 0.105 * Math.abs(breath) ** 1.5) : 0, now(this.ctx), 0.02);
    this.pantTone.frequency.setTargetAtTime(inn ? 1900 : 1250, now(this.ctx), 0.03);
  }
  sniff(n = 2) {
    if (!this.ready) return;
    const t = now(this.ctx);
    for (let i = 0; i < n; i++) this.puff(t + i * 0.13 + R() * 0.02, { type: 'highpass', f: 2300, f2: 3600, a: 0.02, d: 0.055, v: 0.045 });
  }
  crunch(k = 1) {
    if (!this.ready) return;
    const t = now(this.ctx);
    for (let i = 0; i < 6; i++) this.puff(t + i * 0.013 + R() * 0.012, { f: 1300 + R() * 2600, q: 2.5, a: 0.001, d: 0.016 + R() * 0.02, v: 0.20 * k * (1 - i * 0.11) });
    this.puff(t, { type: 'lowpass', f: 700, a: 0.002, d: 0.05, v: 0.14 * k });
  }
  lick() {
    if (!this.ready) return;
    const t = now(this.ctx);
    this.puff(t, { f: 700, f2: 2100, q: 2, a: 0.012, d: 0.05, v: 0.055 });
    this.tone(t + 0.045, { f: 380, f2: 720, a: 0.004, d: 0.03, v: 0.018 });
  }
  lap() {
    if (!this.ready) return;
    const t = now(this.ctx);
    this.puff(t, { f: 900, f2: 2600, q: 1.5, a: 0.008, d: 0.05, v: 0.06 });
    this.tone(t + 0.03, { f: 420 + R() * 120, f2: 980 + R() * 200, a: 0.004, d: 0.045, v: 0.045 });
  }
  flap() {
    if (!this.ready) return;
    const t = now(this.ctx);
    for (let i = 0; i < 13; i++) {
      const v = Math.sin((i / 12) * Math.PI) ** 0.7;
      this.puff(t + 0.06 + i * 0.066, { type: 'lowpass', f: 1300, f2: 420, a: 0.004, d: 0.045, v: 0.15 * v, pan: i % 2 ? 0.3 : -0.3 });
    }
  }
  yawn() {
    if (!this.ready) return;
    const t = now(this.ctx);
    this.tone(t, { type: 'triangle', f: 620, curve: [[0.10, 900], [0.42, 380]], a: 0.06, d: 0.36, v: 0.035 });
    this.puff(t, { f: 1500, f2: 600, q: 0.8, a: 0.08, d: 0.45, v: 0.035 });
  }
  snore() {
    if (!this.ready) return;
    const t = now(this.ctx);
    this.puff(t, { type: 'lowpass', f: 330, f2: 480, a: 0.45, d: 0.4, v: 0.05 });
    this.puff(t + 0.95, { type: 'lowpass', f: 620, f2: 260, a: 0.12, d: 0.6, v: 0.035 });
  }
  boop() {
    if (!this.ready) return;
    this.tone(now(this.ctx), { f: 480, f2: 790, a: 0.006, d: 0.10, v: 0.12 });
  }
  step(v = 1) {
    if (!this.ready) return;
    this.puff(now(this.ctx), { f: 900 + R() * 700, q: 0.8, a: 0.006, d: 0.05, v: 0.020 * v });
  }
  /** Soft plucked notes while she is being petted. */
  happy(joy) {
    if (!this.ready) return;
    const scale = [392, 440, 523.25, 587.33, 659.25, 783.99, 880];
    this.note = Math.max(0, Math.min(6, this.note + Math.floor(R() * 3) - 1 + (joy > 0.8 && R() < 0.3 ? 1 : 0)));
    const f = scale[this.note], t = now(this.ctx);
    this.tone(t, { f, a: 0.004, d: 0.42, v: 0.045 });
    this.tone(t, { f: f * 3.01, a: 0.002, d: 0.10, v: 0.010 });
  }

  // ---------------------------------------------------------------- things
  tick() { if (this.ready) this.puff(now(this.ctx), { f: 1700, q: 3, a: 0.001, d: 0.03, v: 0.07 }); }
  bounce(v) {
    if (!this.ready) return;
    const t = now(this.ctx);
    this.tone(t, { f: 250, f2: 120, a: 0.002, d: 0.07, v: 0.20 * v });
    this.puff(t, { f: 1200, q: 1, a: 0.001, d: 0.02, v: 0.06 * v });
  }
  whoosh() { if (this.ready) this.puff(now(this.ctx), { f: 500, f2: 1700, q: 1.2, a: 0.05, d: 0.14, v: 0.06 }); }
  pop() { if (this.ready) this.tone(now(this.ctx), { f: 340, f2: 620, a: 0.003, d: 0.05, v: 0.07 }); }

  /** Now and then, a bird in the oak tree. */
  update(dt) {
    if (!this.ready) return;
    if ((this.birdIn -= dt) > 0) return;
    this.birdIn = 3 + R() * 7;
    this.bird();
  }
  bird() {
    const t = now(this.ctx), base = 2600 + R() * 1700, n = 2 + Math.floor(R() * 4), pan = R() * 1.6 - 0.8, up = R() < 0.5;
    for (let i = 0; i < n; i++) {
      const f = base * (1 + (R() - 0.5) * 0.16);
      this.tone(t + i * (0.10 + R() * 0.05), { f: f * (up ? 0.86 : 1.16), f2: f * (up ? 1.18 : 0.84), a: 0.012, d: 0.055 + R() * 0.05, v: 0.012 + R() * 0.010, pan });
    }
  }
}

// How loud each sound is, measured with an offline render so they sit naturally together.
export const LOUD = {
  bark: 4.1, crunch: 2.9, lick: 4.1, lap: 2.1, sniff: 1.1, flap: 3.7, yawn: 1.9, snore: 3.3,
  boop: 1.4, happy: 1.6, bounce: 1.0, tick: 3.9, whoosh: 5.2, pop: 1.4, step: 4.1, bird: 2.1,
};
for (const k of Object.keys(LOUD)) {
  const play = Sound.prototype[k];
  Sound.prototype[k] = function (...a) {
    if (!this.ready) return;
    this.vol = LOUD[k];
    try { play.apply(this, a); } catch { /* a missed sound must never trip up Gracie */ }
  };
}
