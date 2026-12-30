// Sound of a pair of wings.

import { clamp } from '../engine/math.ts';
import { randomBetween } from './noise.ts';

/** Loudness of the overtones of a wing beat; the first value is the constant part. */
const OVERTONES = [0, 1, 0.55, 0.42, 0.22, 0.17, 0.12, 0.09, 0.05, 0.04, 0.03];
/** The second wave is slightly higher: the two beat against each other. */
const DETUNE = 1.0125;

export function createWingWave(context: AudioContext) {
  const real = new Float32Array(OVERTONES);
  const imaginary = new Float32Array(real.length).map((_, i) => (i ? real[i]! * Math.sin(i * 2.1) : 0));
  return context.createPeriodicWave(real, imaginary);
}

/** Two waves with many overtones and a trembling loudness. */
export class Buzz {
  /** Bee that uses this voice. */
  id = -1;
  level = 0;
  private readonly context: AudioContext;
  private readonly wave: OscillatorNode;
  private readonly detunedWave: OscillatorNode;
  private readonly filter: BiquadFilterNode;
  private readonly gain: GainNode;
  private readonly panner: StereoPannerNode;

  constructor(context: AudioContext, wingWave: PeriodicWave, output: AudioNode) {
    this.context = context;
    this.wave = new OscillatorNode(context, { frequency: 230 });
    this.wave.setPeriodicWave(wingWave);
    this.detunedWave = new OscillatorNode(context, { frequency: 233 });
    this.detunedWave.setPeriodicWave(wingWave);
    this.filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 1200, Q: 0.4 });
    this.gain = new GainNode(context, { gain: 0 });
    this.panner = new StereoPannerNode(context);
    const tremble = new OscillatorNode(context, { frequency: randomBetween(9, 17), type: 'triangle' });
    const trembleDepth = new GainNode(context, { gain: 0.13 });
    const trembling = new GainNode(context, { gain: 1 });
    tremble.connect(trembleDepth).connect(trembling.gain);
    this.wave.connect(this.filter);
    this.detunedWave.connect(this.filter);
    this.filter.connect(trembling).connect(this.gain).connect(this.panner).connect(output);
    this.wave.start();
    this.detunedWave.start();
    tremble.start();
  }

  /** brightness: cut-off frequency of the filter. glide: time constant of the change in seconds. */
  set(frequency: number, gain: number, pan = 0, brightness = 1200, glide = 0.06) {
    const now = this.context.currentTime;
    this.level = gain;
    this.wave.frequency.setTargetAtTime(frequency, now, glide);
    this.detunedWave.frequency.setTargetAtTime(frequency * DETUNE, now, glide);
    this.gain.gain.setTargetAtTime(gain, now, glide);
    this.panner.pan.setTargetAtTime(clamp(pan, -1, 1), now, glide);
    this.filter.frequency.setTargetAtTime(brightness, now, glide);
  }
}
