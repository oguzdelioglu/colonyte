// The last stretch of all sounds. They go to both ears, or, when two people share a screen and a pair of earphones, each
// half goes to an ear of its own, and the other ear hears nothing of it.

/** -1: the left one, 1: the right one. */
export type Ear = -1 | 1;

/** How one half of the screen is heard. */
export interface Hearing {
  /** The only ear that hears it, or 0: both do. */
  ear: Ear | 0;
  /** For both ears: from which side it comes more. */
  side: Ear | 0;
}

/** With both players in both ears, each one is heard more from their own side, and together they are not louder than one. */
const SIDE_PAN = 0.35;
const SIDE_VOLUME = 0.75;
/** What only one ear hears seems quieter. */
const EAR_VOLUME = 1.3;
const FADE_SECONDS = 0.08;
/** What an ear hears in the test, in Hz. */
const TEST_MELODY = [523, 659, 784];
const TEST_NOTE_SECONDS = 0.16;

const numberOf = (ear: Ear) => (ear < 0 ? 0 : 1);

// ---- the test of the settings ----

let playTest: (ear: Ear) => void = () => {};
export const onEarTest = (listener: typeof playTest) => {
  playTest = listener;
};
/** A short melody in one ear, so that two people know who takes which earphone. */
export const testEar = (ear: Ear) => playTest(ear);

export class EarOutput {
  /** All sounds come in here, in stereo. */
  readonly input: GainNode;
  /** What the speakers get. */
  readonly end: GainNode;
  private readonly context: AudioContext;
  private readonly panner: StereoPannerNode;
  private readonly both: GainNode;
  private readonly single: readonly [GainNode, GainNode];
  private readonly merger: ChannelMergerNode;

  constructor(context: AudioContext) {
    this.context = context;
    this.input = new GainNode(context);
    this.end = new GainNode(context);
    this.panner = new StereoPannerNode(context);
    this.both = new GainNode(context);
    this.input.connect(this.panner).connect(this.both).connect(this.end);

    // one ear gets left and right mixed together, so that nothing is missing
    const mono = new GainNode(context, { channelCount: 1, channelCountMode: 'explicit' });
    this.merger = new ChannelMergerNode(context, { numberOfInputs: 2 });
    this.single = [new GainNode(context, { gain: 0 }), new GainNode(context, { gain: 0 })];
    this.input.connect(mono);
    this.single.forEach((gain, channel) => {
      mono.connect(gain).connect(this.merger, 0, channel);
    });
    this.merger.connect(this.end);
    this.end.connect(context.destination);
  }

  /** isShared: there is another half. */
  route({ ear, side }: Hearing, isShared: boolean) {
    this.fade(this.panner.pan, side * SIDE_PAN);
    const volume = isShared && side ? SIDE_VOLUME : 1;
    this.fade(this.both.gain, ear ? 0 : volume);
    this.single.forEach((gain, channel) => {
      this.fade(gain.gain, ear && numberOf(ear) === channel ? EAR_VOLUME : 0);
    });
  }

  /** Ends exactly at the value: an ear that is off is silent. */
  private fade(param: AudioParam, value: number) {
    const now = this.context.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(value, now + FADE_SECONDS);
  }

  test(ear: Ear, volume: number) {
    const { context } = this;
    TEST_MELODY.forEach((frequency, i) => {
      const start = context.currentTime + i * TEST_NOTE_SECONDS;
      const note = new OscillatorNode(context, { type: 'triangle', frequency });
      const gain = new GainNode(context, { gain: 0 });
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + TEST_NOTE_SECONDS * 2.5);
      note.connect(gain).connect(this.merger, 0, numberOf(ear));
      note.start(start);
      note.stop(start + TEST_NOTE_SECONDS * 2.6);
      note.onended = () => gain.disconnect();
    });
  }
}
