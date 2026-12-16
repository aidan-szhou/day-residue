/**
 * Procedural sound (no asset files yet). Everything runs through one low-pass
 * filter: the dream is muffled while the eyes are open and opens up, clearer
 * and a little louder, while they are closed.
 */
export class AudioDirector {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private lp!: BiquadFilterNode;
  private hum!: GainNode;
  private room!: GainNode;
  private white!: AudioBuffer;
  private brown!: AudioBuffer;
  private closed = false;
  private muffle = 1100;
  private tickOn = false;
  private tickAcc = 0;

  /** Must be called from a user gesture. */
  start() {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = this.gain(0.9);
    this.master.connect(ctx.destination);
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.frequency.value = this.muffle;
    this.lp.Q.value = 0.5;
    this.lp.connect(this.master);
    this.white = this.noise(2, false);
    this.brown = this.noise(4, true);

    // Fluorescent hum: mains fundamental, harmonic, and a thin buzz.
    this.hum = this.gain(0);
    this.hum.connect(this.lp);
    for (const [f, v] of [[60, 0.5], [120, 0.35], [180, 0.12]]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const g = this.gain(v);
      o.connect(g).connect(this.hum);
      o.start();
    }
    const buzz = this.loop(this.white);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 4200;
    bp.Q.value = 6;
    buzz.connect(bp).connect(this.gain(0.08)).connect(this.hum);

    // Room tone.
    this.room = this.gain(0);
    this.room.connect(this.lp);
    const tone = this.loop(this.brown);
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 260;
    tone.connect(low).connect(this.room);
  }

  reset() {
    this.setHum(0);
    this.setRoom(0);
    this.setTick(false);
    this.setMuffle(1100);
  }

  setHum(level: number) {
    if (this.ctx) this.hum.gain.setTargetAtTime(level * 0.05, this.ctx.currentTime, 0.4);
  }

  setRoom(level: number) {
    if (this.ctx) this.room.gain.setTargetAtTime(level * 0.25, this.ctx.currentTime, 0.4);
  }

  setTick(on: boolean) {
    this.tickOn = on;
  }

  setMuffle(hz: number) {
    this.muffle = hz;
    if (this.ctx && !this.closed) this.lp.frequency.setTargetAtTime(hz, this.ctx.currentTime, 0.3);
  }

  step() {
    const ctx = this.ctx;
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 260 + Math.random() * 120;
    bp.Q.value = 0.9;
    const g = this.env(0.16, 0.005, 0.12);
    src.connect(bp).connect(g).connect(this.lp);
    src.start(ctx.currentTime, Math.random() * 1.5, 0.2);
  }

  tick() {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = 2100;
    const g = this.env(0.03, 0.001, 0.02);
    o.connect(g).connect(this.lp);
    o.start();
    o.stop(ctx.currentTime + 0.05);
  }

  chime(level = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const f of [880, 1320]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const g = this.env(0.035 * level, 0.02, 1.4);
      o.connect(g).connect(this.master);
      o.start();
      o.stop(ctx.currentTime + 1.6);
    }
  }

  whoosh(dur = 1.6) {
    const ctx = this.ctx;
    if (!ctx) return;
    const src = this.loop(this.white);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(180, ctx.currentTime);
    bp.frequency.exponentialRampToValueAtTime(2400, ctx.currentTime + dur);
    const g = this.gain(0);
    g.gain.linearRampToValueAtTime(0.12, ctx.currentTime + dur * 0.6);
    g.gain.linearRampToValueAtTime(0, ctx.currentTime + dur);
    src.connect(bp).connect(g).connect(this.master);
    src.stop(ctx.currentTime + dur + 0.05);
  }

  /** A door creaking somewhere; pan is -1 (left) .. 1 (right). */
  creak(pan = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(70, t);
    for (let i = 1; i <= 12; i++) o.frequency.linearRampToValueAtTime(60 + Math.random() * 50, t + i * 0.1);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    const g = this.env(0.09, 0.08, 1.2);
    o.connect(lp).connect(g).connect(p).connect(this.master);
    o.start();
    o.stop(t + 1.4);
  }

  /** A soft, heavy plush footstep. pan -1..1, volume 0..1. */
  bearStep(pan: number, volume: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(this.master);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
    o.connect(this.env(0.35 * volume, 0.004, 0.2)).connect(p);
    o.start();
    o.stop(t + 0.3);
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    src.connect(lp).connect(this.env(0.25 * volume, 0.004, 0.12)).connect(p);
    src.start(t, Math.random() * 1.5, 0.2);
  }

  /** Two low thumps; louder the closer the bear is. */
  heartbeat(volume: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const delay of [0, 0.17]) {
      const o = ctx.createOscillator();
      o.frequency.value = 52;
      const g = ctx.createGain();
      const t = ctx.currentTime + delay;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.3 * volume, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.2);
    }
  }

  /** The bear's first appearance: a low falling drone with a breath of noise. */
  reveal() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 2.2);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 500;
    o.connect(lp).connect(this.env(0.2, 0.05, 2.2)).connect(this.master);
    o.start();
    o.stop(t + 2.4);
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 0.7;
    src.connect(bp).connect(this.env(0.06, 0.3, 1.6)).connect(this.master);
    src.start(t, 0, 2);
  }

  /** A light switch. */
  click() {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = 1400;
    o.connect(this.env(0.08, 0.001, 0.03)).connect(this.master);
    o.start();
    o.stop(ctx.currentTime + 0.06);
  }

  /** The bear got you. */
  caught() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.6);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    o.connect(lp).connect(this.env(0.18, 0.005, 0.6)).connect(this.master);
    o.start();
    o.stop(t + 0.7);
  }

  update(dt: number, eyesClosed: boolean) {
    const ctx = this.ctx;
    if (!ctx) return;
    if (eyesClosed !== this.closed) {
      this.closed = eyesClosed;
      this.lp.frequency.setTargetAtTime(eyesClosed ? 9000 : this.muffle, ctx.currentTime, eyesClosed ? 0.25 : 0.12);
      this.master.gain.setTargetAtTime(eyesClosed ? 1.15 : 0.9, ctx.currentTime, 0.3);
    }
    if (this.tickOn) {
      this.tickAcc += dt;
      if (this.tickAcc >= 1) {
        this.tickAcc -= 1;
        this.tick();
      }
    }
  }

  private gain(v: number) {
    const g = (this.ctx as AudioContext).createGain();
    g.gain.value = v;
    return g;
  }

  /** Gain node with a quick attack and exponential decay, starting now. */
  private env(peak: number, attack: number, decay: number) {
    const ctx = this.ctx as AudioContext;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  private loop(buf: AudioBuffer) {
    const src = (this.ctx as AudioContext).createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start();
    return src;
  }

  private noise(seconds: number, brown: boolean) {
    const ctx = this.ctx as AudioContext;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else {
        d[i] = w;
      }
    }
    return buf;
  }
}
