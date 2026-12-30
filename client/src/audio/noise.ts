// Computed sound material: noise, the echo of a small room, and a loop of singing crickets.

const PINK_FADE_SAMPLES = 4000;
const ECHO_SECONDS = 0.7;
const ECHO_ATTACK_SECONDS = 0.004;

export const randomBetween = (min: number, max: number) => min + Math.random() * (max - min);

/** Random value from -1 to 1. */
const noise = () => Math.random() * 2 - 1;

function createMonoBuffer(context: AudioContext, seconds: number, fill: (samples: Float32Array) => void) {
  const { sampleRate } = context;
  const buffer = context.createBuffer(1, Math.floor(sampleRate * seconds), sampleRate);
  fill(buffer.getChannelData(0));
  return buffer;
}

export const createWhiteNoise = (context: AudioContext) =>
  createMonoBuffer(context, 2.5, (samples) => {
    for (let i = 0; i < samples.length; i++) samples[i] = noise();
  });

/** Softer noise for wind and hive. Its end fades into its beginning, so that the loop has no click. */
export const createPinkNoise = (context: AudioContext) =>
  createMonoBuffer(context, 4, (samples) => {
    // three low-pass filters added up
    let low = 0;
    let middle = 0;
    let high = 0;
    for (let i = 0; i < samples.length; i++) {
      const white = noise();
      low = 0.997 * low + 0.029 * white;
      middle = 0.985 * middle + 0.032 * white;
      high = 0.95 * high + 0.048 * white;
      samples[i] = (low + middle + high + white * 0.02) * 1.9;
    }
    for (let i = 0; i < PINK_FADE_SAMPLES; i++) {
      const share = i / PINK_FADE_SAMPLES;
      samples[i] = samples[i]! * share + samples[samples.length - PINK_FADE_SAMPLES + i]! * (1 - share);
    }
  });

/** Impulse response of a small room: the inside of the hive. */
export function createRoomEcho(context: AudioContext) {
  const { sampleRate } = context;
  const echo = context.createBuffer(2, Math.floor(sampleRate * ECHO_SECONDS), sampleRate);
  const attackSamples = sampleRate * ECHO_ATTACK_SECONDS;
  for (let channel = 0; channel < 2; channel++) {
    const samples = echo.getChannelData(channel);
    for (let i = 0; i < samples.length; i++)
      samples[i] = noise() * Math.exp((-i / sampleRate) * 9) * (i < attackSamples ? i / attackSamples : 1);
  }
  return echo;
}

/** Seven crickets, each with its own pitch and rhythm: three short pulses, then a pause. */
export const createCricketLoop = (context: AudioContext) =>
  createMonoBuffer(context, 3.2, (samples) => {
    for (let cricket = 0; cricket < 7; cricket++) {
      const frequency = 3900 + cricket * 170;
      const period = 0.42 + cricket * 0.037;
      const offset = Math.random() * period;
      const gain = 0.2 / (1 + cricket * 0.5);
      for (let i = 0; i < samples.length; i++) {
        const time = i / context.sampleRate;
        const inPeriod = (time + offset) % period;
        if (inPeriod >= 0.1) continue;
        const pulse = (inPeriod % 0.033) / 0.02;
        if (pulse < 1) samples[i]! += Math.sin(time * frequency * Math.PI * 2) * Math.sin(pulse * Math.PI) * gain;
      }
    }
  });
