// Sound without any files: WebAudio creates the wings, the hum of the hive, nature and all short effects.

import { clamp } from '../engine/math.ts';
import type { GameClient } from '../game/game.ts';
import { hearing, isHalf, onSeat } from '../game/seat.ts';
import { onSettings, settings } from '../ui/store.ts';
import { Ambience } from './ambience.ts';
import { BodySounds } from './body-sounds.ts';
import { createWingWave } from './buzz.ts';
import { type Ear, EarOutput, onEarTest } from './ears.ts';
import { FightSounds } from './fight-sounds.ts';
import { MenuMusic } from './nature.ts';
import { createPinkNoise, createRoomEcho, createWhiteNoise } from './noise.ts';
import { busLevel, Voices } from './voices.ts';
import { Wings } from './wings.ts';

/** Melodies of the scent signals, by the number of the signal. */
const SIGNAL_MELODIES = [
  [523, 659],
  [587, 740, 880],
  [494, 392, 494],
  [392, 330],
  [659, 784, 659],
  [440, 587],
];
const DEFAULT_SIGNAL_MELODY = [523];
/** The beats of the wing duet, each one higher than the one before. */
const DUET_NOTES = [392, 440, 523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760];
/** The smell of the goal, from a trace of it to very strong. */
const SCENT_NOTES = [440, 523, 587, 698];

const EAR_TEST_VOLUME = 0.3;

export class Sound {
  ctx: AudioContext | null = null;
  /** The menu is open: quiet music instead of the sounds of the game. */
  menu = true;
  muted = false;
  /** The player has touched the page: from now on the browser allows sound. */
  private isAllowed = false;
  private time = 0;
  // ---- exist as soon as `ctx` exists ----
  /** Main volume. */
  private out!: GainNode;
  /** With two players everyone has an ear of their own. */
  private ears!: EarOutput;
  /** How this half was heard a moment ago. */
  private heard = '';
  private wingBus!: GainNode;
  private natureBus!: GainNode;
  /** Share of the echo. */
  private echo!: GainNode;
  private voices!: Voices;
  private wings!: Wings;
  private ambience!: Ambience;
  private bodySounds!: BodySounds;
  private fight!: FightSounds;
  private music!: MenuMusic;

  constructor() {
    const start = () => this.allow();
    addEventListener('pointerdown', start, true);
    // Safari allows sound only when the finger is lifted
    addEventListener('pointerup', start, true);
    addEventListener('keydown', start, true);
    onSettings(() => {
      if (settings.vol > 0) {
        if (this.isAllowed) this.allow();
      } else void this.ctx?.suspend();
      this.applyVolume();
    });
    onSeat(() => this.applyVolume());
    onEarTest((ear) => this.testEar(ear));
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden || settings.vol <= 0) void this.ctx.suspend();
      else this.resume();
    });
  }

  /** Short sounds start at the level of their own setting. The lasting ones (wings, nature) are turned down here. */
  private applyVolume() {
    const { ctx } = this;
    if (!ctx) return;
    const glide = (node: GainNode, volume: number) => node.gain.setTargetAtTime(volume, ctx.currentTime, 0.05);
    glide(this.out, this.muted ? 0 : this.mainVolume);
    glide(this.wingBus, busLevel('vWing'));
    const { ear, side, leads } = hearing(this.menu);
    glide(this.natureBus, leads ? busLevel('vAmb') : 0);
    this.heard = `${ear}${side}${leads}`;
    this.ears.route({ ear, side }, isHalf());
  }

  private get mainVolume() {
    return settings.vol ** 1.7 * 1.25;
  }

  /** The settings let one ear sound. */
  private testEar(ear: Ear) {
    if (!this.ctx) this.allow();
    if (this.ctx) this.ears.test(ear, this.mainVolume * EAR_TEST_VOLUME);
  }

  /**
   * The player has used the page, so the browser allows sound. With the sound off, and in automatic tests, no audio
   * context is opened at all. ?sound opens it in tests too.
   */
  allow() {
    this.isAllowed = true;
    const isTest = navigator.webdriver && !location.search.includes('sound');
    if (settings.vol <= 0 || isTest) return;
    if (this.ctx) {
      if (this.ctx.state !== 'running' && !document.hidden) this.resume();
      return;
    }
    let context: AudioContext;
    try {
      context = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    this.ctx = context;
    this.build(context);
    this.applyVolume();
  }

  /** A phone can refuse, for example during a call. The next touch tries again. */
  private resume() {
    this.ctx?.resume().catch(() => {});
  }

  private build(context: AudioContext) {
    const compressor = new DynamicsCompressorNode(context, {
      threshold: -16,
      ratio: 5,
      attack: 0.004,
      release: 0.2,
    });
    this.out = new GainNode(context, { gain: 0 });
    this.ears = new EarOutput(context);
    this.out.connect(compressor).connect(this.ears.input);
    this.wingBus = new GainNode(context, { gain: busLevel('vWing') });
    this.natureBus = new GainNode(context, { gain: busLevel('vAmb') });
    this.wingBus.connect(this.out);
    this.natureBus.connect(this.out);

    const white = createWhiteNoise(context);
    const pink = createPinkNoise(context);
    const room = new ConvolverNode(context, { buffer: createRoomEcho(context) });
    this.echo = new GainNode(context, { gain: 0.18 });
    this.echo
      .connect(room)
      .connect(new GainNode(context, { gain: 0.5 }))
      .connect(this.out);

    const wingWave = createWingWave(context);
    this.voices = new Voices(context, this.out, this.echo, white);
    this.wings = new Wings(context, wingWave, this.wingBus);
    this.ambience = new Ambience(context, this.voices, this.natureBus, { white, pink }, wingWave);
    this.fight = new FightSounds(context, this.voices);
    this.bodySounds = new BodySounds(this.voices, (effect) => this.cue(effect));
    this.music = new MenuMusic(this.voices);
  }

  update(dt: number, game: GameClient | null) {
    const { ctx } = this;
    if (ctx?.state !== 'running') return;
    this.time += dt;
    const self = this.menu ? null : game?.self;
    const { ear, side, leads } = hearing(this.menu);
    if (this.heard !== `${ear}${side}${leads}`) this.applyVolume();
    this.ambience.isQuiet = !leads;
    if (!self || !game) {
      if (leads) this.music.update(dt);
      this.wings.updateMenu();
      this.ambience.updateMenu(dt);
      return;
    }
    this.wings.update(this.time, game);
    this.echo.gain.setTargetAtTime(0.1 + game.scene.inside * 0.5, ctx.currentTime, 0.25);
    this.ambience.update(dt, this.time, game);
    this.bodySounds.update(dt, self, game.own.act, game.predictor.view);
    this.fight.update(dt, game);
  }

  /**
   * Plays a short sound by its name. value: strength of a heartbeat or damage of a blow, or the number of a signal.
   * tests/e2e/audio.ts reads the names from the source text of this method, so they stay here as `case` labels.
   */
  cue(name: string, value = 0) {
    if (!this.ctx) return;
    const { voices, fight } = this;
    switch (name) {
      // ---- interface and progress ----
      case 'tap':
        voices.pluck(660, 0.05);
        break;
      case 'step':
        voices.pluck(880, 0.018);
        break;
      case 'soft':
        voices.melody([587, 784], 0.1, 0.07);
        break;
      case 'duty':
        voices.melody([392, 523], 0.11, 0.08);
        break;
      case 'done':
        voices.melody([523, 659, 784], 0.075, 0.12);
        break;
      case 'level':
        voices.melody([392, 523, 659, 784, 1047], 0.08, 0.13);
        break;
      case 'born':
        voices.melody([294, 392, 440, 587, 784], 0.15, 0.1);
        break;
      case 'end':
        voices.melody([587, 523, 440, 392, 294], 0.34, 0.1);
        break;
      case 'ring':
        voices.melody([659, 988], 0.06, 0.1);
        break;
      case 'zone':
        voices.pluck(988, 0.045);
        break;
      case 'fine':
        voices.melody([784, 1175], 0.05, 0.1);
        break;
      // a flower is empty or a meal is over; the bee can carry no more; the colony has got it
      case 'gathered':
        voices.melody([698, 880], 0.07, 0.08);
        break;
      case 'full':
        voices.melody([523, 698, 880, 1047], 0.055, 0.1);
        break;
      case 'stored':
        voices.tone(220, 165, 0.12, 0.1, { type: 'triangle' });
        voices.melody([698, 523], 0.08, 0.07);
        break;
      case 'offer':
        voices.melody([440, 587], 0.09, 0.06);
        break;
      case 'perk':
        voices.melody([523, 698, 880], 0.09, 0.09);
        break;
      case 'event':
        voices.melody([392, 392, 587, 784], 0.12, 0.12);
        voices.tone(196, 196, 0.7, 0.1, { type: 'triangle' });
        break;
      case 'late':
        voices.melody([440, 349], 0.13, 0.08);
        break;
      // tasks for two: counting down and the start, a beat of the wing duet and one that is missed, a touch, a lifted load
      case 'count':
        voices.pluck(523, 0.12);
        break;
      case 'go':
        voices.melody([784, 1047], 0.07, 0.14);
        break;
      case 'note':
        voices.pluck(DUET_NOTES[clamp(value, 1, DUET_NOTES.length) - 1]!, 0.13);
        voices.hiss(0.24, 300, 0.7, 0.2, { to: 1400 });
        break;
      // a taut thread of a web is cut through
      case 'snap':
        voices.pluck(440 + 110 * clamp(value, 1, 6), 0.16);
        voices.hiss(0.07, 2600, 0.8, 0.14);
        break;
      case 'offbeat':
        voices.tone(185, 165, 0.16, 0.1, { type: 'triangle' });
        break;
      case 'tag':
        voices.hiss(0.16, 700, 0.8, 0.25, { to: 2200 });
        voices.melody([880, 659, 880], 0.06, 0.1);
        break;
      case 'lift':
        voices.tone(165, 220, 0.2, 0.12, { type: 'triangle' });
        voices.melody([392, 587], 0.09, 0.08);
        break;
      // the smell of the goal gets stronger: a little higher each time
      case 'scent':
        voices.pluck(SCENT_NOTES[clamp(value, 1, SCENT_NOTES.length) - 1]!, 0.08);
        break;
      case 'sig':
        voices.melody(SIGNAL_MELODIES[value] ?? DEFAULT_SIGNAL_MELODY, 0.08, 0.09);
        break;

      // ---- body and movement ----
      case 'beat': {
        const strength = Math.min(value, 1);
        voices.tone(62, 44, 0.13, 0.2 + 0.24 * strength, { attack: 0.008, echo: false });
        voices.tone(56, 40, 0.15, 0.13 + 0.18 * strength, { attack: 0.008, at: 0.17, echo: false });
        break;
      }
      case 'dodge':
        voices.hiss(0.32, 420, 0.8, 0.4, { to: 2400 });
        break;
      case 'dash':
        voices.hiss(0.2, 600, 0.7, 0.2, { to: 2600 });
        break;
      case 'grounded':
        voices.tone(262, 247, 0.12, 0.07, { type: 'triangle' });
        voices.tone(208, 196, 0.16, 0.07, { type: 'triangle', at: 0.11 });
        break;
      case 'whoosh':
        voices.hiss(0.6, 260, 0.7, 0.3, { to: 1300 });
        break;
      case 'web':
        for (const [i, frequency] of [196, 233, 311].entries())
          voices.tone(frequency * 1.06, frequency, 0.5, 0.13, { type: 'triangle', at: i * 0.035 });
        break;

      // ---- fight and danger ----
      case 'sting':
      case 'bite':
        fight.attack();
        break;
      case 'hit':
        fight.hit(false);
        break;
      case 'soften':
        fight.hit(true);
        break;
      case 'crit':
        fight.hit(true, true);
        break;
      case 'end2':
        fight.beat();
        break;
      case 'hurt':
        fight.hurt(clamp(value / 30, 0.25, 1));
        break;
      case 'grabbed':
        fight.grabbed();
        break;
      case 'clasp':
        fight.clasp();
        break;
      case 'alarm':
        fight.alarm();
        break;
      case 'warn':
        voices.tone(330, 311, 0.16, 0.12, { type: 'triangle' });
        voices.tone(262, 247, 0.26, 0.13, { type: 'triangle', at: 0.17 });
        break;
      case 'screech':
        voices.tone(2300, 3300, 0.1, 0.12, { type: 'sawtooth' });
        voices.tone(3300, 1700, 0.3, 0.13, { type: 'sawtooth', at: 0.1 });
        break;
      case 'aim':
        voices.tone(494, 740, 0.1, 0.13, { type: 'triangle' });
        voices.tone(740, 1108, 0.12, 0.13, { type: 'triangle', at: 0.11 });
        break;
    }
  }
}
