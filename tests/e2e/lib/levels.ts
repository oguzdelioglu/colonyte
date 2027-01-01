// Listens to the audio engine of a page. Chrome is muted, so nobody hears anything of it.
import { evaluate, type View } from './page.ts';

export interface Level {
  peak: number;
  /** Root mean square: how loud it is on average. */
  rms: number;
}

declare const sound: any;

/**
 * Puts `measureLevel(milliseconds, node, channel)` into the page, which listens to the output of the engine or of one of
 * its nodes, to all of it or to one channel.
 */
export const installMeter = (view: View) =>
  view.evaluate(() => {
    const SAMPLES = 2048;
    /** Louder values than this are broken numbers. */
    const LARGEST_SAMPLE = 9;
    const samples = new Float32Array(SAMPLES);
    (window as any).measureLevel = async (milliseconds: number, node: AudioNode = sound.out, channel?: number) => {
      const analyser = new AnalyserNode(sound.ctx, { fftSize: SAMPLES });
      const splitter = new ChannelSplitterNode(sound.ctx, { numberOfOutputs: 2 });
      if (channel === undefined) node.connect(analyser);
      else node.connect(splitter).connect(analyser, channel);
      let peak = 0;
      let sumOfSquares = 0;
      let count = 0;
      const startedAt = performance.now();
      while (performance.now() - startedAt < milliseconds) {
        analyser.getFloatTimeDomainData(samples);
        for (const sample of samples) {
          const amplitude = Math.abs(sample);
          // written this way round, so that NaN is caught too
          if (!(amplitude < LARGEST_SAMPLE)) return { peak: Number.NaN, rms: Number.NaN };
          peak = Math.max(peak, amplitude);
          sumOfSquares += sample * sample;
          count++;
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      node.disconnect(channel === undefined ? analyser : splitter);
      return { peak, rms: Math.sqrt(sumOfSquares / count) };
    };
  });

/** What the left and the right ear get from a page. */
export async function listenWithBothEars(view: View, milliseconds: number): Promise<[left: Level, right: Level]> {
  const listen = (channel: number) => `measureLevel(${milliseconds},sound.ears.end,${channel})`;
  return evaluate(view, `Promise.all([${listen(0)},${listen(1)}])`);
}
