// Continuous sounds of the surroundings: wind, rain, hum of the hive and crickets, and now and then a bird or a frog.
// They stay in the background: no lasting sound is louder than the player's own wings (tests/e2e/audio.ts measures it).

import { Mode } from '../../../shared/actions.ts';
import { Kind } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import { POND } from '../../../shared/world.ts';
import { clamp, wrapPi } from '../engine/math.ts';
import type { GameClient } from '../game/game.ts';
import { croak, singBird } from './nature.ts';
import { createCricketLoop, randomBetween } from './noise.ts';
import type { Voices } from './voices.ts';

/** Noise that runs without end. */
interface NoiseBed {
  gain: GainNode;
  filter: BiquadFilterNode;
}

/** Wing beats of the colony in Hz. */
const HUM_FREQUENCIES = [178, 201, 226, 239, 252, 268];
/** The hive is heard within this distance from its entrance. */
const HIVE_RANGE = 150;
const FROG_RANGE = 500;
/** Pauses between two calls, in seconds. */
const BIRD_PAUSE = [9, 26] as const;
const FROG_PAUSE = [9, 24] as const;
/** To a hornet the hive sounds quieter. */
const HIVE_LEVEL_FOR_HORNET = 0.4;

export class Ambience {
  /** The other half of the screen sounds: no birds and frogs here. */
  isQuiet = false;
  private readonly context: AudioContext;
  private readonly voices: Voices;
  private readonly output: AudioNode;
  private readonly wind: NoiseBed;
  private readonly rain: NoiseBed;
  private readonly hive: NoiseBed;
  private readonly hum: GainNode;
  private readonly crickets: GainNode;
  private nextBirdIn = 5;
  private nextFrogIn = 6;

  constructor(
    context: AudioContext,
    voices: Voices,
    output: AudioNode,
    noise: { white: AudioBuffer; pink: AudioBuffer },
    wingWave: PeriodicWave,
  ) {
    this.context = context;
    this.voices = voices;
    this.output = output;
    this.wind = this.createBed(noise.pink, 300, 0.6);
    this.rain = this.createBed(noise.pink, 1500, 0.4);
    this.hive = this.createBed(noise.pink, 270, 0.9);
    this.hum = this.createHum(wingWave);
    this.crickets = this.createCrickets();
  }

  private createBed(buffer: AudioBuffer, frequency: number, q: number): NoiseBed {
    const { context } = this;
    const source = new AudioBufferSourceNode(context, { buffer, loop: true });
    const filter = new BiquadFilterNode(context, { type: 'bandpass', frequency, Q: q });
    const gain = new GainNode(context, { gain: 0 });
    source.connect(filter).connect(gain).connect(this.output);
    source.start(0, Math.random() * 2);
    return { gain, filter };
  }

  /** Six voices whose loudness and pitch drift slowly. */
  private createHum(wingWave: PeriodicWave): GainNode {
    const { context } = this;
    const hum = new GainNode(context, { gain: 0 });
    const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 620 });
    for (const frequency of HUM_FREQUENCIES) {
      const wave = new OscillatorNode(context, { frequency });
      const gain = new GainNode(context, { gain: 0.16 });
      const loudnessDrift = new OscillatorNode(context, { frequency: randomBetween(0.07, 0.31) });
      const loudnessDepth = new GainNode(context, { gain: 0.09 });
      const pitchDrift = new OscillatorNode(context, { frequency: randomBetween(0.11, 0.4) });
      const pitchDepth = new GainNode(context, { gain: 4 });
      wave.setPeriodicWave(wingWave);
      loudnessDrift.connect(loudnessDepth).connect(gain.gain);
      pitchDrift.connect(pitchDepth).connect(wave.frequency);
      wave.connect(gain).connect(filter);
      wave.start();
      loudnessDrift.start();
      pitchDrift.start();
    }
    filter.connect(hum).connect(this.output);
    return hum;
  }

  private createCrickets(): GainNode {
    const { context } = this;
    const source = new AudioBufferSourceNode(context, { buffer: createCricketLoop(context), loop: true });
    const gain = new GainNode(context, { gain: 0 });
    source.connect(gain).connect(this.output);
    source.start();
    return gain;
  }

  private glide(param: AudioParam, value: number, seconds = 0.25) {
    param.setTargetAtTime(value, this.context.currentTime, seconds);
  }

  /** In the menu: a little wind and single birds. */
  updateMenu(dt: number) {
    this.glide(this.wind.gain.gain, 0.008);
    this.glide(this.hum.gain, 0);
    this.glide(this.hive.gain.gain, 0);
    this.glide(this.rain.gain.gain, 0);
    this.glide(this.crickets.gain, 0);
    if (this.isQuiet) return;
    this.nextBirdIn -= dt;
    if (this.nextBirdIn >= 0) return;
    this.nextBirdIn = randomBetween(...BIRD_PAUSE);
    singBird(this.voices, randomBetween(-0.9, 0.9), randomBetween(0.3, 0.8));
  }

  update(dt: number, time: number, game: GameClient) {
    const player = game.predictor.view;
    const { inside, atmosphere, calendar, weather } = game.scene;
    const outside = 1 - inside;
    const speed = Math.hypot(player.vx, player.vy, player.vz);
    this.mixHive(player, game, inside, outside);
    this.mixWind(player, game, outside, speed, time);
    this.glide(this.rain.gain.gain, weather.snow > 0.3 ? 0 : weather.rain * (0.012 + 0.03 * outside));
    this.glide(this.rain.filter.frequency, inside > 0.5 ? 500 : 1500);
    const { season } = calendar;
    const warmth = clamp((season - 0.6) * 3) * clamp((2.4 - season) * 3);
    this.glide(this.crickets.gain, atmosphere.night * warmth * outside * 0.03 * (1 - weather.rain), 0.8);
    if (outside > 0.4 && weather.rain < 0.3 && !this.isQuiet)
      this.callAnimals(dt, player, game.input.yaw, atmosphere.night, season);
  }

  private mixHive(player: Body, game: GameClient, inside: number, outside: number) {
    const gate = game.world.gate(0);
    const distance = Math.hypot(player.x - gate[0], player.y - gate[1], player.z - gate[2]);
    const closeness = clamp(1 - distance / HIVE_RANGE);
    const level = game.self!.kind === Kind.hornet ? HIVE_LEVEL_FOR_HORNET : 1;
    this.glide(this.hum.gain, (inside * 0.034 + closeness * closeness * 0.016 * outside) * level);
    this.glide(this.hive.gain.gain, (inside * 0.022 + closeness * 0.012 * outside) * level);
  }

  /** The wind of the weather, which comes and goes, and in flight also the air that rushes past. */
  private mixWind(player: Body, game: GameClient, outside: number, speed: number, time: number) {
    const strength = game.scene.wind[1];
    const airflow = player.mode === Mode.fly ? 0.00014 * speed : 0;
    const gust = 1 + 0.35 * Math.sin(time * 0.31) * Math.sin(time * 0.13);
    this.glide(this.wind.gain.gain, outside * (0.006 + 0.011 * strength) * gust + airflow, 0.4);
    const frequency = 240 + strength * 110 + speed * 1.6 + Math.sin(time * 0.6) * 30;
    this.glide(this.wind.filter.frequency, frequency, 0.4);
  }

  private callAnimals(dt: number, player: Body, yaw: number, night: number, season: number) {
    if (night < 0.45 && season < 2.95) {
      this.nextBirdIn -= dt;
      if (this.nextBirdIn < 0) {
        this.nextBirdIn = randomBetween(...BIRD_PAUSE) * (season < 1.2 ? 1 : 1.8);
        singBird(this.voices, randomBetween(-0.95, 0.95), randomBetween(0.25, 0.9));
      }
    }
    const toPond = Math.hypot(player.x - POND.x, player.z - POND.z);
    if (toPond >= FROG_RANGE || season >= 2.2) return;
    this.nextFrogIn -= dt * (0.4 + night);
    if (this.nextFrogIn >= 0) return;
    this.nextFrogIn = randomBetween(...FROG_PAUSE);
    const angle = wrapPi(Math.atan2(-(POND.x - player.x), -(POND.z - player.z)) - yaw);
    croak(this.voices, -Math.sin(angle) * 0.8, 0.03 * (1 - toPond / FROG_RANGE) ** 1.5);
  }
}
