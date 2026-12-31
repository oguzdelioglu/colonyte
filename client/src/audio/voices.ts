// Building blocks of all short sounds: a gliding tone, a hiss, and the plucked kalimba.

import { settings } from '../ui/store.ts';

/** Volume setting that a sound belongs to: effects, wings, nature or interface. */
export type Bus = 'vFx' | 'vWing' | 'vAmb' | 'vUi';

export const busLevel = (bus: Bus) => settings[bus] ** 1.5;

/** With more sounds than this at the same time, new ones are left out. */
const MAX_LIVE_SOUNDS = 40;
const INAUDIBLE_GAIN = 1e-3;

interface ToneOptions {
  type?: OscillatorType;
  /** Delay in seconds. */
  at?: number;
  pan?: number;
  attack?: number;
  /** false: without echo. */
  echo?: boolean;
  bus?: Bus;
}

interface HissOptions {
  type?: BiquadFilterType;
  /** Frequency at the end. */
  to?: number;
  at?: number;
  pan?: number;
}

interface SampleOptions {
  at?: number;
  pan?: number;
  /** Speed: above 1 it is higher and shorter. */
  rate?: number;
}

export class Voices {
  private readonly context: AudioContext;
  private readonly output: AudioNode;
  private readonly echo: AudioNode;
  private readonly whiteNoise: AudioBuffer;
  private liveCount = 0;

  constructor(context: AudioContext, output: AudioNode, echo: AudioNode, whiteNoise: AudioBuffer) {
    this.context = context;
    this.output = output;
    this.echo = echo;
    this.whiteNoise = whiteNoise;
  }

  /** A tone that glides from one frequency to another. */
  tone(from: number, to: number, seconds: number, gain: number, options: ToneOptions = {}) {
    const { context } = this;
    const { type = 'sine', at = 0, pan = 0, attack = 0.006, echo = true, bus = 'vFx' } = options;
    if (this.liveCount > MAX_LIVE_SOUNDS) return;
    const peak = gain * busLevel(bus);
    if (peak < INAUDIBLE_GAIN) return;
    const start = context.currentTime + at;
    const source = new OscillatorNode(context, { type, frequency: from });
    const envelope = new GainNode(context, { gain: 0 });
    const panner = new StereoPannerNode(context, { pan });
    source.frequency.setValueAtTime(from, start);
    source.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + seconds);
    shapeEnvelope(envelope, start, peak, attack, seconds);
    source.connect(envelope).connect(panner).connect(this.output);
    if (echo) panner.connect(this.echo);
    this.countUntilEnd(source, panner);
    source.start(start);
    source.stop(start + seconds + 0.06);
  }

  /** Filtered noise. */
  hiss(seconds: number, frequency: number, q: number, gain: number, options: HissOptions = {}) {
    const { context } = this;
    const { type = 'bandpass', to, at = 0, pan = 0 } = options;
    if (this.liveCount > MAX_LIVE_SOUNDS) return;
    const peak = gain * busLevel('vFx');
    if (peak < INAUDIBLE_GAIN) return;
    const start = context.currentTime + at;
    const source = new AudioBufferSourceNode(context, { buffer: this.whiteNoise });
    const filter = new BiquadFilterNode(context, { type, frequency, Q: q });
    const envelope = new GainNode(context, { gain: 0 });
    const panner = new StereoPannerNode(context, { pan });
    if (to) {
      filter.frequency.setValueAtTime(frequency, start);
      filter.frequency.exponentialRampToValueAtTime(to, start + seconds);
    }
    shapeEnvelope(envelope, start, peak, 0.003, seconds);
    source.connect(filter).connect(envelope).connect(panner).connect(this.output);
    this.countUntilEnd(source, panner);
    source.start(start, Math.random() * 2, seconds + 0.05);
  }

  /** A computed sound. */
  sample(buffer: AudioBuffer, gain: number, options: SampleOptions = {}) {
    const { context } = this;
    const { at = 0, pan = 0, rate = 1 } = options;
    if (this.liveCount > MAX_LIVE_SOUNDS) return;
    const level = gain * busLevel('vFx');
    if (level < INAUDIBLE_GAIN) return;
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate: rate });
    const panner = new StereoPannerNode(context, { pan });
    source
      .connect(new GainNode(context, { gain: level }))
      .connect(panner)
      .connect(this.output);
    panner.connect(this.echo);
    this.countUntilEnd(source, panner);
    source.start(context.currentTime + at);
  }

  /** Kalimba: the main sound of the interface and of the music. */
  pluck(frequency: number, gain = 0.12, at = 0, pan = 0) {
    const bus = 'vUi';
    this.tone(frequency, frequency * 0.999, 0.9, gain, { at, pan, attack: 0.003, bus });
    this.tone(frequency * 2.76, frequency * 2.75, 0.12, gain * 0.3, { at, pan, attack: 0.002, bus });
    this.tone(frequency * 5.4, frequency * 5.4, 0.05, gain * 0.13, { at, pan, attack: 0.001, bus });
  }

  /** Kalimba notes one after the other, moving from left to right. */
  melody(notes: number[], stepSeconds = 0.085, gain = 0.11) {
    for (const [i, note] of notes.entries()) this.pluck(note, gain, i * stepSeconds, (i - notes.length / 2) * 0.12);
  }

  private countUntilEnd(source: AudioScheduledSourceNode, panner: AudioNode) {
    this.liveCount++;
    source.onended = () => {
      this.liveCount--;
      panner.disconnect();
    };
  }
}

function shapeEnvelope(envelope: GainNode, start: number, peak: number, attack: number, decay: number) {
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(peak, start + attack);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
}
