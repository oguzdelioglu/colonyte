// Ses: dosya yok, her şey WebAudio ile üretilir. Kanat vızıltıları, kovan uğultusu, doğa ve kısa efektler.
import { Act, Mode } from '../../../shared/actions.ts';
import { Kind } from '../../../shared/constants.ts';
import { POND, Surf } from '../../../shared/world.ts';
import { clamp, wrapPi } from '../engine/math.ts';
import type { GameClient } from '../game/game.ts';
import { onSettings, settings } from '../ui/store.ts';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** Bir böceğin kanat sesi: zengin harmonikli dalga + titrek genlik. */
class Buzz {
  private o: OscillatorNode;
  private o2: OscillatorNode;
  private f: BiquadFilterNode;
  private g: GainNode;
  private p: StereoPannerNode;
  private c: AudioContext;
  id = -1;
  level = 0;
  constructor(c: AudioContext, wave: PeriodicWave, out: AudioNode) {
    this.c = c;
    this.o = new OscillatorNode(c, { frequency: 230 });
    this.o.setPeriodicWave(wave);
    this.o2 = new OscillatorNode(c, { frequency: 233 });
    this.o2.setPeriodicWave(wave);
    this.f = new BiquadFilterNode(c, { type: 'lowpass', frequency: 1200, Q: 0.4 });
    this.g = new GainNode(c, { gain: 0 });
    this.p = new StereoPannerNode(c);
    const lfo = new OscillatorNode(c, { frequency: rnd(9, 17), type: 'triangle' });
    const lg = new GainNode(c, { gain: 0.13 });
    const am = new GainNode(c, { gain: 1 });
    lfo.connect(lg).connect(am.gain);
    this.o.connect(this.f);
    this.o2.connect(this.f);
    this.f.connect(am).connect(this.g).connect(this.p).connect(out);
    this.o.start();
    this.o2.start();
    lfo.start();
  }
  set(hz: number, gain: number, pan = 0, bright = 1200, k = 0.06) {
    const t = this.c.currentTime;
    this.level = gain;
    this.o.frequency.setTargetAtTime(hz, t, k);
    this.o2.frequency.setTargetAtTime(hz * 1.0125, t, k);
    this.g.gain.setTargetAtTime(gain, t, k);
    this.p.pan.setTargetAtTime(clamp(pan, -1, 1), t, k);
    this.f.frequency.setTargetAtTime(bright, t, k);
  }
}
type Bus = 'vFx' | 'vWing' | 'vAmb' | 'vUi';
interface Bed {
  g: GainNode;
  f: BiquadFilterNode;
}
export class Sound {
  ctx: AudioContext | null = null;
  private out!: GainNode;
  private wet!: GainNode;
  private me!: Buzz;
  private others: Buzz[] = [];
  private hive!: Bed;
  private hum!: GainNode;
  private wind!: Bed;
  private rain!: Bed;
  private crick!: GainNode;
  private white!: AudioBuffer;
  private pink!: AudioBuffer;
  private t = 0;
  private birdT = 2;
  private frogT = 3;
  private stepT = 0;
  private actT = 0;
  private lastMode = -1;
  private lastAct = 0;
  private musicT = 1.2;
  private note = 2; /** açılışta kalimba çalar */
  menu = true;
  private live = 0;
  muted = false;
  constructor() {
    const go = () => this.start();
    addEventListener('pointerdown', go, true);
    addEventListener('keydown', go, true);
    onSettings(() => {
      if (settings.vol > 0) {
        if (this.ready) this.start();
      } else void this.ctx?.suspend();
      this.volume();
    });
    document.addEventListener('visibilitychange', () => {
      const c = this.ctx;
      if (!c) return;
      if (document.hidden || settings.vol <= 0) void c.suspend();
      else void c.resume();
    });
  }
  private wingBus!: GainNode;
  private ambBus!: GainNode;
  /** Kısa sesler kendi yolunun düzeyiyle başlar; sürekli sesler (kanat, doğa) düğümden kısılır. */
  private lv(b: Bus) {
    return settings[b] ** 1.5;
  }
  private volume() {
    const c = this.ctx;
    if (!c) return;
    const set = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, c.currentTime, 0.05);
    set(this.out, this.muted ? 0 : settings.vol ** 1.7 * 1.25);
    set(this.wingBus, this.lv('vWing'));
    set(this.ambBus, this.lv('vAmb'));
  }
  private ready = false;
  /** Ses kapalıyken ve otomatik testlerde hiç ses bağlamı açılmaz (?sound testlerde zorlar). */
  private start() {
    this.ready = true;
    if (settings.vol <= 0 || (navigator.webdriver && !location.search.includes('sound'))) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    let c: AudioContext;
    try {
      c = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    this.ctx = c;
    const comp = new DynamicsCompressorNode(c, { threshold: -16, ratio: 5, attack: 0.004, release: 0.2 });
    this.out = new GainNode(c, { gain: 0 });
    this.out.connect(comp).connect(c.destination);
    this.wingBus = new GainNode(c, { gain: this.lv('vWing') });
    this.ambBus = new GainNode(c, { gain: this.lv('vAmb') });
    this.wingBus.connect(this.out);
    this.ambBus.connect(this.out);
    const n = c.sampleRate;
    const buf = (sec: number, f: (i: number, b: Float32Array) => void) => {
      const b = c.createBuffer(1, Math.floor(n * sec), n);
      const d = b.getChannelData(0);
      f(0, d);
      return b;
    };
    this.white = buf(2.5, (_i, d) => {
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    });
    this.pink = buf(4, (_i, d) => {
      let a = 0;
      let b = 0;
      let e = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        a = 0.997 * a + 0.029 * w;
        b = 0.985 * b + 0.032 * w;
        e = 0.95 * e + 0.048 * w;
        d[i] = (a + b + e + w * 0.02) * 1.9;
      }
      const f = 4000;
      for (let i = 0; i < f; i++) {
        const k = i / f;
        d[i] = d[i]! * k + d[d.length - f + i]! * (1 - k);
      }
    });
    // kısa oda yankısı: kovan içi
    const ir = c.createBuffer(2, Math.floor(n * 0.7), n);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < d.length; i++)
        d[i] = (Math.random() * 2 - 1) * Math.exp((-i / n) * 9) * (i < n * 0.004 ? i / (n * 0.004) : 1);
    }
    const conv = new ConvolverNode(c, { buffer: ir });
    this.wet = new GainNode(c, { gain: 0.18 });
    this.wet
      .connect(conv)
      .connect(new GainNode(c, { gain: 0.5 }))
      .connect(this.out);
    const real = new Float32Array([0, 1, 0.55, 0.42, 0.22, 0.17, 0.12, 0.09, 0.05, 0.04, 0.03]);
    const imag = new Float32Array(real.length).map((_, i) => (i ? real[i]! * Math.sin(i * 2.1) : 0));
    const wave = c.createPeriodicWave(real, imag);
    this.me = new Buzz(c, wave, this.wingBus);
    this.others = Array.from({ length: 6 }, () => new Buzz(c, wave, this.wingBus));
    const bed = (b: AudioBuffer, type: BiquadFilterType, hz: number, q: number): Bed => {
      const s = new AudioBufferSourceNode(c, { buffer: b, loop: true });
      const f = new BiquadFilterNode(c, { type, frequency: hz, Q: q });
      const g = new GainNode(c, { gain: 0 });
      s.connect(f).connect(g).connect(this.ambBus);
      s.start(0, Math.random() * 2);
      return { g, f };
    };
    this.wind = bed(this.pink, 'bandpass', 420, 0.5);
    this.rain = bed(this.white, 'bandpass', 3600, 0.35);
    this.hive = bed(this.pink, 'bandpass', 270, 0.9);
    this.hum = new GainNode(c, { gain: 0 });
    const hf = new BiquadFilterNode(c, { type: 'lowpass', frequency: 620 });
    for (const hz of [178, 201, 226, 239, 252, 268]) {
      const o = new OscillatorNode(c, { frequency: hz });
      const g = new GainNode(c, { gain: 0.16 });
      const l = new OscillatorNode(c, { frequency: rnd(0.07, 0.31) });
      const lg = new GainNode(c, { gain: 0.09 });
      const d = new OscillatorNode(c, { frequency: rnd(0.11, 0.4) });
      const dg = new GainNode(c, { gain: 4 });
      o.setPeriodicWave(wave);
      l.connect(lg).connect(g.gain);
      d.connect(dg).connect(o.frequency);
      o.connect(g).connect(hf);
      o.start();
      l.start();
      d.start();
    }
    hf.connect(this.hum).connect(this.ambBus);
    // cırcır böcekleri: hazır döngü
    const cb = buf(3.2, (_i, d) => {
      for (let v = 0; v < 7; v++) {
        const f = 3900 + v * 170;
        const per = 0.42 + v * 0.037;
        const off = Math.random() * per;
        const g = 0.2 / (1 + v * 0.5);
        for (let i = 0; i < d.length; i++) {
          const tt = i / n;
          const k = (tt + off) % per;
          if (k < 0.1) {
            const p = (k % 0.033) / 0.02;
            if (p < 1) d[i]! += Math.sin(tt * f * Math.PI * 2) * Math.sin(p * Math.PI) * g;
          }
        }
      }
    });
    const cs = new AudioBufferSourceNode(c, { buffer: cb, loop: true });
    this.crick = new GainNode(c, { gain: 0 });
    cs.connect(this.crick).connect(this.ambBus);
    cs.start();
    this.volume();
  }

  // ---- kısa sesler ----
  private env(g: GainNode, t: number, peak: number, a: number, d: number) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  private tone(
    f0: number,
    f1: number,
    dur: number,
    gain: number,
    o: { type?: OscillatorType; at?: number; pan?: number; a?: number; wet?: boolean; bus?: Bus } = {},
  ) {
    const c = this.ctx;
    if (!c) return;
    if (this.live > 40) return;
    gain *= this.lv(o.bus ?? 'vFx');
    if (gain < 1e-3) return;
    const t = c.currentTime + (o.at ?? 0);
    const s = new OscillatorNode(c, { type: o.type ?? 'sine', frequency: f0 });
    const g = new GainNode(c, { gain: 0 });
    const p = new StereoPannerNode(c, { pan: o.pan ?? 0 });
    s.frequency.setValueAtTime(f0, t);
    s.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g, t, gain, o.a ?? 0.006, dur);
    s.connect(g).connect(p).connect(this.out);
    if (o.wet !== false) p.connect(this.wet);
    this.live++;
    s.onended = () => {
      this.live--;
      p.disconnect();
    };
    s.start(t);
    s.stop(t + dur + 0.06);
  }
  private hiss(
    dur: number,
    hz: number,
    q: number,
    gain: number,
    o: { to?: number; at?: number; pan?: number; type?: BiquadFilterType } = {},
  ) {
    const c = this.ctx;
    if (!c || this.live > 40) return;
    gain *= this.lv('vFx');
    if (gain < 1e-3) return;
    const t = c.currentTime + (o.at ?? 0);
    const s = new AudioBufferSourceNode(c, { buffer: this.white });
    const f = new BiquadFilterNode(c, { type: o.type ?? 'bandpass', frequency: hz, Q: q });
    const g = new GainNode(c, { gain: 0 });
    const p = new StereoPannerNode(c, { pan: o.pan ?? 0 });
    if (o.to) {
      f.frequency.setValueAtTime(hz, t);
      f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    }
    this.env(g, t, gain, 0.003, dur);
    s.connect(f).connect(g).connect(p).connect(this.out);
    this.live++;
    s.onended = () => {
      this.live--;
      p.disconnect();
    };
    s.start(t, Math.random() * 2, dur + 0.05);
  }
  /** Kalimba: arayüzün ve müziğin ana sesi. */
  private pluck(hz: number, gain = 0.12, at = 0, pan = 0) {
    const bus = 'vUi';
    this.tone(hz, hz * 0.999, 0.9, gain, { at, pan, a: 0.003, bus });
    this.tone(hz * 2.76, hz * 2.75, 0.12, gain * 0.3, { at, pan, a: 0.002, bus });
    this.tone(hz * 5.4, hz * 5.4, 0.05, gain * 0.13, { at, pan, a: 0.001, bus });
  }
  cue(name: string, v = 0) {
    if (!this.ctx) return;
    const p = (l: number[], step = 0.085, g = 0.11) =>
      l.forEach((n, i) => this.pluck(n, g, i * step, (i - l.length / 2) * 0.12));
    switch (name) {
      case 'tap':
        this.pluck(660, 0.05);
        break;
      case 'soft':
        p([587, 784], 0.1, 0.07);
        break;
      case 'duty':
        p([392, 523], 0.11, 0.08);
        break;
      case 'done':
        p([523, 659, 784], 0.075, 0.12);
        break;
      case 'level':
        p([392, 523, 659, 784, 1047], 0.08, 0.13);
        break;
      case 'born':
        p([294, 392, 440, 587, 784], 0.15, 0.1);
        break;
      case 'end':
        p([587, 523, 440, 392, 294], 0.34, 0.1);
        break;
      case 'ring':
        p([659, 988], 0.06, 0.1);
        break;
      case 'zone':
        this.pluck(988, 0.045);
        break;
      case 'fine':
        p([784, 1175], 0.05, 0.1);
        break;
      case 'beat':
        v = Math.min(v, 1);
        this.tone(62, 44, 0.13, 0.2 + 0.24 * v, { a: 0.008, wet: false });
        this.tone(56, 40, 0.15, 0.13 + 0.18 * v, { a: 0.008, at: 0.17, wet: false });
        break;
      case 'grabbed':
        this.tone(180, 60, 0.3, 0.34, { type: 'triangle' });
        this.hiss(0.2, 700, 0.8, 0.34, { to: 200 });
        break;
      case 'end2':
        this.tone(520, 130, 0.16, 0.2, { type: 'square' });
        this.hiss(0.16, 2200, 0.9, 0.26, { to: 500 });
        p([523, 784], 0.07, 0.11);
        break;
      case 'hurt': {
        const k = clamp(v / 30, 0.25, 1);
        this.tone(150, 52, 0.22, 0.34 * k, { type: 'triangle' });
        this.hiss(0.12, 900, 0.8, 0.3 * k, { to: 240 });
        break;
      }
      case 'hit':
        this.hiss(0.05, 2600, 1.2, 0.2);
        this.tone(420, 190, 0.07, 0.16, { type: 'square' });
        break;
      case 'sting':
        this.tone(310, 640, 0.13, 0.1, { type: 'sawtooth' });
        this.hiss(0.06, 4200, 2, 0.12);
        break;
      case 'bite':
        this.hiss(0.05, 1500, 3, 0.26);
        this.hiss(0.05, 1100, 3, 0.26, { at: 0.06 });
        break;
      case 'alarm':
        for (let i = 0; i < 5; i++)
          this.tone(i % 2 ? 415 : 494, i % 2 ? 392 : 466, 0.11, 0.1, { type: 'sawtooth', at: i * 0.1 });
        break;
      case 'warn':
        this.tone(330, 311, 0.16, 0.12, { type: 'triangle' });
        this.tone(262, 247, 0.26, 0.13, { type: 'triangle', at: 0.17 });
        break;
      case 'screech':
        this.tone(2300, 3300, 0.1, 0.12, { type: 'sawtooth' });
        this.tone(3300, 1700, 0.3, 0.13, { type: 'sawtooth', at: 0.1 });
        break;
      case 'dodge':
        this.hiss(0.32, 420, 0.8, 0.4, { to: 2400 });
        break;
      case 'dash':
        this.hiss(0.2, 600, 0.7, 0.2, { to: 2600 });
        break;
      case 'aim':
        this.tone(494, 740, 0.1, 0.13, { type: 'triangle' });
        this.tone(740, 1108, 0.12, 0.13, { type: 'triangle', at: 0.11 });
        break;
      case 'crit':
        this.hiss(0.07, 3200, 1.4, 0.26);
        this.tone(660, 220, 0.12, 0.2, { type: 'square' });
        p([784, 1175], 0.05, 0.1);
        break;
      case 'offer':
        p([440, 587], 0.09, 0.06);
        break;
      case 'perk':
        p([523, 698, 880], 0.09, 0.09);
        break;
      case 'event':
        p([392, 392, 587, 784], 0.12, 0.12);
        this.tone(196, 196, 0.7, 0.1, { type: 'triangle' });
        break;
      case 'late':
        p([440, 349], 0.13, 0.08);
        break;
      case 'web':
        for (const [i, f] of [196, 233, 311].entries())
          this.tone(f * 1.06, f, 0.5, 0.13, { type: 'triangle', at: i * 0.035 });
        break;
      case 'sig':
        p(
          [
            [523, 659],
            [587, 740, 880],
            [494, 392, 494],
            [392, 330],
            [659, 784, 659],
            [440, 587],
          ][v] ?? [523],
          0.08,
          0.09,
        );
        break;
      case 'whoosh':
        this.hiss(0.6, 260, 0.7, 0.3, { to: 1300 });
        break;
    }
  }
  private bird(pan: number, far: number) {
    const g = 0.05 * far;
    const k = Math.random();
    if (k < 0.32) {
      const a = rnd(3300, 3900);
      const b = a * 1.28;
      for (let i = 0; i < 6; i++)
        this.tone(i % 2 ? a : b, i % 2 ? a * 0.98 : b * 0.97, 0.09, g, { at: i * 0.13, pan, bus: 'vAmb' });
    } else if (k < 0.6) {
      const f = rnd(4200, 5600);
      for (let i = 0, n = 7 + Math.floor(Math.random() * 9); i < n; i++)
        this.tone(f * (1 - i * 0.012), f * 0.8, 0.045, g * 0.8, { at: i * 0.062, pan, bus: 'vAmb' });
    } else if (k < 0.86) {
      let at = 0;
      for (let i = 0; i < 4 + Math.random() * 5; i++) {
        const f = rnd(2300, 4300);
        const d = rnd(0.06, 0.2);
        this.tone(f, f * rnd(0.75, 1.3), d, g, { at, pan, bus: 'vAmb' });
        at += d + rnd(0.03, 0.1);
      }
    } else {
      this.tone(668, 655, 0.2, g * 1.5, { pan, a: 0.03, bus: 'vAmb' });
      this.tone(532, 522, 0.3, g * 1.5, { at: 0.34, pan, a: 0.03, bus: 'vAmb' });
    }
  }
  private frog(pan: number, g: number) {
    const f = rnd(190, 250);
    for (let k = 0, n = 2 + Math.floor(Math.random() * 3); k < n; k++)
      for (let i = 0; i < 7; i++)
        this.tone(f, f * 0.92, 0.024, g, { type: 'square', at: k * 0.5 + i * 0.034, pan, wet: false, bus: 'vAmb' });
  }

  /** Açılış ekranında seyrek, pentatonik ezgi. */
  private music(dt: number) {
    if ((this.musicT -= dt) > 0) return;
    const S = [220, 261.6, 293.7, 349.2, 392, 440, 523.3, 587.3, 698.5];
    this.note = clamp(this.note + Math.round(rnd(-2.4, 2.4)), 0, S.length - 1);
    this.pluck(S[this.note]!, rnd(0.028, 0.05), 0, rnd(-0.5, 0.5));
    if (Math.random() < 0.3) this.pluck(S[Math.max(0, this.note - 2)]! / 2, 0.035, 0.02, 0);
    this.musicT = [0.42, 0.84, 0.84, 1.26, 1.68][Math.floor(Math.random() * 5)]!;
  }

  update(dt: number, g: GameClient | null) {
    const c = this.ctx;
    if (c?.state !== 'running') return;
    const T = c.currentTime;
    const set = (n: AudioParam, v: number, k = 0.25) => n.setTargetAtTime(v, T, k);
    this.t += dt;
    const s = this.menu ? null : g?.self;
    if (!s || !g) {
      this.music(dt);
      this.me.set(228, 0.012, 0.35, 700, 0.4);
      for (const b of this.others) if (b.level) b.set(230, 0);
      set(this.wind.g.gain, 0.05);
      set(this.hum.gain, 0);
      set(this.hive.g.gain, 0);
      set(this.rain.g.gain, 0);
      set(this.crick.gain, 0);
      if ((this.birdT -= dt) < 0) {
        this.birdT = rnd(3, 9);
        this.bird(rnd(-0.9, 0.9), rnd(0.3, 0.8));
      }
      return;
    }
    const v = g.pred.view;
    const S = g.scene;
    const inside = S.inside;
    const hornet = s.kind === Kind.hornet;
    const sp = Math.hypot(v.vx, v.vy, v.vz);
    const fly = v.mode === Mode.fly;
    const out = 1 - inside;
    const night = S.at.night;
    const season = S.cal.season;
    const act = s.act;
    const base = hornet ? 98 : 218;
    // kendi kanadı: itki arttıkça tizleşir
    if (fly)
      this.me.set(
        base * (1 + 0.1 * clamp(sp / 80) + 0.07 * clamp(v.vy / 30, -1, 1)) + Math.sin(this.t * 1.7) * 2,
        (hornet ? 0.085 : 0.052) * (0.75 + 0.5 * clamp(sp / 80)),
        0,
        760 + sp * 9,
      );
    else if (act === Act.fan) this.me.set(196, 0.05, 0, 900);
    else if (act === Act.shiver || v.mode === Mode.cling) this.me.set(236 + Math.sin(this.t * 40) * 4, 0.034, 0, 480);
    else if (act === Act.waggle)
      this.me.set(258, Math.sin(this.t * 13.5 * Math.PI * 2) > -0.1 ? 0.075 : 0.004, 0, 1100, 0.008);
    else if (v.mode === Mode.held) this.me.set(base * 1.16 + Math.sin(this.t * 23) * 22, 0.05, 0, 1300, 0.02);
    else this.me.set(base * 0.7, 0, 0, 500, 0.05);
    // yakındaki kanatlar: en yakın altı uçan, eşek arısı uzaktan duyulur
    const yaw = g.input.yaw;
    const l: { id: number; w: number; hz: number; g: number; pan: number; br: number }[] = [];
    for (const [id, o] of g.net.remotes) {
      const p = g.seen(id);
      if (!p || o.net.kind > Kind.queen) continue;
      const big = o.net.kind === Kind.hornet;
      const wg = o.net.act === Act.waggle;
      if (p.mode !== Mode.fly && o.net.act !== Act.fan && !wg && p.mode !== Mode.cling) continue;
      const x = p.x - v.x;
      const y = p.y - v.y;
      const z = p.z - v.z;
      const d = Math.hypot(x, y, z);
      const R = big ? 190 : 62;
      if (d > R) continue;
      const a = wrapPi(Math.atan2(-x, -z) - yaw);
      const vr = ((p.vx - v.vx) * x + (p.vy - v.vy) * y + (p.vz - v.vz) * z) / (d + 1);
      const fall = (1 - d / R) ** 2 / (1 + d * (big ? 0.016 : 0.07));
      l.push({
        id,
        w: fall * (big ? 3 : 1),
        hz: (big ? 96 + (id % 7) : wg ? 256 : 212 + ((id * 7) % 34)) * (1 - clamp(vr / 900, -0.12, 0.12)),
        g: (big ? 0.2 : 0.045) * fall * (wg ? (Math.sin(this.t * 84 + id) > 0 ? 1.4 : 0.1) : 1),
        pan: -Math.sin(a) * clamp(d / 6) * 0.85,
        br: (big ? 900 : 1300) * (Math.cos(a) < 0 ? 0.6 : 1),
      });
    }
    l.sort((a, b) => b.w - a.w);
    const want = l.slice(0, this.others.length);
    const free: Buzz[] = [];
    for (const b of this.others) {
      const w = want.findIndex((q) => q.id === b.id);
      if (w >= 0) {
        const q = want[w]!;
        b.set(q.hz, q.g, q.pan, q.br, 0.03);
        want.splice(w, 1);
      } else {
        if (b.level) b.set(200, 0, 0, 800);
        free.push(b);
      }
    }
    for (const q of want) {
      const b = free.pop();
      if (!b) break;
      b.id = q.id;
      b.set(q.hz, q.g, q.pan, q.br, 0.05);
    }
    // ortam
    const h = g.world.gate(0);
    const near = clamp(1 - Math.hypot(v.x - h[0], v.y - h[1], v.z - h[2]) / 150);
    const pop = hornet ? 0.4 : 1;
    set(this.hum.gain, (inside * 0.05 + near * near * 0.022 * out) * pop);
    set(this.hive.g.gain, (inside * 0.1 + near * 0.05 * out) * pop);
    set(this.wet.gain, 0.1 + inside * 0.5);
    const wind = S.wind[1];
    set(this.wind.g.gain, out * (0.04 + 0.1 * wind) + (fly ? 0.0016 * sp : 0), 0.15);
    set(this.wind.f.frequency, 300 + wind * 260 + sp * 7 + Math.sin(this.t * 0.6) * 60, 0.2);
    set(this.rain.g.gain, S.wx.snow > 0.3 ? 0 : S.wx.rain * (0.028 + 0.075 * out));
    set(this.rain.f.frequency, inside > 0.5 ? 700 : 3600);
    const warm = clamp((season - 0.6) * 3) * clamp((2.4 - season) * 3);
    set(this.crick.gain, night * warm * out * 0.11 * (1 - S.wx.rain), 0.8);
    if (out > 0.4 && S.wx.rain < 0.3) {
      if (night < 0.45 && season < 2.95 && (this.birdT -= dt) < 0) {
        this.birdT = rnd(1.6, 8) * (season < 1.2 ? 1 : 1.8);
        this.bird(rnd(-0.95, 0.95), rnd(0.25, 0.9));
      }
      const dp = Math.hypot(v.x - POND.x, v.z - POND.z);
      if (dp < 900 && season < 2.2 && (this.frogT -= dt * (0.4 + night)) < 0) {
        this.frogT = rnd(2, 7);
        const a = wrapPi(Math.atan2(-(POND.x - v.x), -(POND.z - v.z)) - yaw);
        this.frog(-Math.sin(a) * 0.8, 0.045 * (1 - dp / 900) ** 1.5);
      }
    }
    // beden sesleri
    if (this.lastMode >= 0 && this.lastMode !== v.mode) {
      if (this.lastMode === Mode.fly && v.mode === Mode.walk) {
        this.tone(130, 70, 0.08, 0.13, { type: 'triangle' });
        this.hiss(0.05, 1400, 1, 0.07);
      } else if (v.mode === Mode.fly && this.lastMode === Mode.walk) this.hiss(0.16, 500, 0.8, 0.12, { to: 1500 });
    }
    this.lastMode = v.mode;
    if (act !== this.lastAct) {
      if (act === Act.sting) this.cue('sting');
      else if (act === Act.bite) this.cue('bite');
      this.lastAct = act;
      this.actT = 0;
    }
    this.actT -= dt;
    if (this.actT <= 0) {
      const soft = (hz: number, q: number, gain: number) =>
        this.hiss(0.03, hz * rnd(0.8, 1.25), q, gain, { pan: rnd(-0.2, 0.2) });
      switch (act) {
        case Act.drink: {
          const f = rnd(340, 520);
          this.tone(f, f * 1.7, 0.07, 0.045);
          this.actT = rnd(0.2, 0.38);
          break;
        }
        case Act.pollen:
        case Act.pack:
        case Act.clean:
        case Act.groom:
          soft(3400, 1.4, 0.05);
          this.actT = rnd(0.07, 0.16);
          break;
        case Act.build:
          soft(1300, 3, 0.09);
          this.actT = rnd(0.12, 0.26);
          break;
        case Act.emerge:
          soft(1900, 2, 0.16);
          this.actT = rnd(0.06, 0.2);
          break;
        case Act.feed:
        case Act.nurse: {
          const f = rnd(420, 620);
          this.tone(f, f * 1.4, 0.05, 0.03);
          this.actT = rnd(0.25, 0.5);
          break;
        }
        default:
          this.actT = 0.1;
      }
    }
    if (v.mode === Mode.walk && sp > 1.2) {
      if ((this.stepT -= dt * sp) < 0) {
        this.stepT = hornet ? 1.05 : 0.7;
        this.hiss(0.014, v.tag === Surf.comb || v.tag === Surf.hive ? 1900 : 3300, 1.6, 0.016, {
          pan: rnd(-0.25, 0.25),
        });
      }
    }
  }
}
