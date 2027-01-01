// Whether the player can fly, and if not, why. One press of the fly key is enough: while cold or wet wings or a daze hold
// the bee back, the press stays valid, the bee shivers, and takes off as soon as it can. In the air the same reasons are
// told before they force it to land. The display is ui/hud/flight-note.ts.
import { Mode } from '../../../shared/actions.ts';
import { Button, HEAT, WET } from '../../../shared/constants.ts';
import {
  coldestMuscles,
  DRIZZLE,
  type Grounding,
  groundingOf,
  isShakenOff,
  wettestWings,
} from '../../../shared/grounding.ts';
import type { Body } from '../../../shared/move.ts';
import { Flag, type SelfState } from '../../../shared/protocol.ts';
import { clamp } from '../engine/math.ts';

/**
 * waiting: the bee gets ready and takes off by itself; blocked: the player has to do something first; fading: the flight
 * is over soon; sinking: it is over.
 */
export type FlightStage = 'waiting' | 'blocked' | 'fading' | 'sinking';

export interface FlightNotice {
  reason: Grounding;
  stage: FlightStage;
  /** 0..1: how far the bee is with getting ready, or how much is left until it sinks. */
  share: number;
  /** Seconds until wet wings are dry enough; 0: unknown. */
  seconds: number;
  isRaining: boolean;
}

/** A new press of one of these means that the player wants something else now. */
const OTHER_WISHES = Button.down | Button.use | Button.attack | Button.guard | Button.dance;
/** A press is forgotten after this long (s). */
const LONGEST_WAIT = 40;
/** What the player has to change stays on the display for this long after the press (s). */
const BLOCKED_SECONDS = 3.5;
/** A bee that hops out of the water and cannot fly yet falls back within this time (s). */
const HOP_SECONDS = 1.2;
/** The time left is estimated after this long (s). */
const MEASURED_AFTER = 0.4;
/** The flight will be over soon below this energy, this far above the lowest temperature (°C), and with wings this wet. */
const LOW = { energy: 6, heat: 2, wet: 0.62 } as const;
/** A warning only ends when its value is better than that by this share. */
const RELIEF = 1.25;

/** What decides in this frame. */
interface Situation {
  grounding: Grounding | null;
  isInWater: boolean;
  /** Also in the water: the rules of the server know no other way of moving there. */
  isFlying: boolean;
  isRaining: boolean;
}

export class FlightCheck {
  /** What the display tells, or null. */
  notice: FlightNotice | null = null;
  /** The press of the fly key is still valid: for the server the key is held. */
  isWaiting = false;
  /** A wait or a refusal has ended. For counting. */
  onEnd: (reason: Grounding, seconds: number, hasTakenOff: boolean) => void = () => {};
  private previousButtons = 0;
  private seconds = 0;
  private hopSeconds = 0;
  /** The fly key was pressed while the bee was sinking. That counts for the ground as well. */
  private wasPressedInFall = false;
  /** At the press. */
  private start = { heat: 0, wet: 0 };

  /** Runs once per frame. `buttons`: what the player holds; `rain`: strength of the rain, 0..1. */
  update(dt: number, self: SelfState | null, body: Body, buttons: number, rain: number) {
    const pressed = buttons & ~this.previousButtons;
    this.previousButtons = buttons;
    if (!self || self.hp <= 0) {
      this.end(false);
      return;
    }
    const isRaining = rain > DRIZZLE && !(self.flags & Flag.inside);
    const isFlying = body.mode === Mode.fly;
    const isInWater = isFlying && body.swim > 0;
    const grounding = this.groundingNow(self, isFlying, isRaining);
    if (body.mode === Mode.walk || isInWater) {
      this.hopSeconds = 0;
      this.onTheGround(dt, self, { grounding, isInWater, isFlying, isRaining }, buttons, pressed);
      return;
    }
    if (!isFlying) {
      this.end(false);
      return;
    }
    this.hopSeconds += dt;
    if (this.isWaiting && grounding && this.hopSeconds < HOP_SECONDS) return;
    this.end(!grounding);
    this.wasPressedInFall = !!grounding && (this.wasPressedInFall || (buttons & Button.up) !== 0);
    this.warnInFlight(self, grounding, isRaining);
  }

  /** The player has opened a window and will not be asked to take off behind it. */
  cancel() {
    this.end(false);
  }

  /** Why the bee cannot fly. The server decides whether, and sends most of what it knows about it. */
  private groundingNow(self: SelfState, isFlying: boolean, isRaining: boolean): Grounding | null {
    if (self.flags & Flag.canFly) return null;
    const { energy, heat, wet, clingers, flags } = self;
    const isStunned = (flags & Flag.stunned) !== 0;
    const reason = groundingOf({ energy, heat, wet, clingers, isStunned, isRaining, isFlying });
    return reason ?? (wet > WET.takeoffInRain ? 'wet' : 'cold');
  }

  // ---- on the ground ----

  private onTheGround(dt: number, self: SelfState, situation: Situation, buttons: number, pressed: number) {
    const { grounding, isInWater, isRaining } = situation;
    if (this.notice?.stage === 'fading' || this.notice?.stage === 'sinking') this.notice = null;
    if (pressed & OTHER_WISHES || this.seconds > LONGEST_WAIT) this.end(false);
    const isHeld = (buttons & Button.up) !== 0 || this.wasPressedInFall;
    this.wasPressedInFall = false;
    if (!grounding) {
      // one press is enough, also to climb out of the water, and right after landing, when the bee does not let go yet
      this.isWaiting ||= isHeld;
      if (this.notice?.stage === 'blocked') this.end(false);
      // nothing holds the bee back any more: the server lets it go in a moment
      else if (this.notice) this.notice.share = 1;
      return;
    }
    const canGetReady = isShakenOff(grounding) || grounding === 'stunned';
    // in the water there is only one thing to do without strength, and it is told without a press
    const isStuck = isInWater && !canGetReady;
    if (!this.notice) {
      if (!this.isWaiting && !isHeld && !isStuck) return;
      this.begin(self);
    }
    this.seconds = pressed & Button.up && !canGetReady ? 0 : this.seconds + dt;
    this.isWaiting = canGetReady;
    if (!canGetReady && !isHeld && !isStuck && this.seconds > BLOCKED_SECONDS) {
      this.end(false);
      return;
    }
    const share = canGetReady ? Math.max(this.notice?.share ?? 0, this.readiness(self, situation)) : 0;
    const seconds = grounding === 'wet' ? this.secondsToDry(self, situation) : 0;
    this.notice = { reason: grounding, stage: canGetReady ? 'waiting' : 'blocked', share, seconds, isRaining };
  }

  private begin({ heat, wet }: SelfState) {
    this.start = { heat, wet };
    this.seconds = 0;
  }

  /** Cold and wet wings get ready at the same time. The slower one counts. */
  private readiness({ heat, wet }: SelfState, situation: Situation): number {
    const { start } = this;
    const warmEnough = coldestMuscles(situation);
    const dryEnough = wettestWings(situation);
    const warmth = start.heat < warmEnough ? (heat - start.heat) / (warmEnough - start.heat) : 1;
    const dryness = start.wet > dryEnough ? (start.wet - wet) / (start.wet - dryEnough) : 1;
    return clamp(Math.min(warmth, dryness));
  }

  private secondsToDry({ wet }: SelfState, situation: Situation): number {
    const dried = this.start.wet - wet;
    if (this.seconds < MEASURED_AFTER || dried <= 0) return 0;
    const missing = wet - wettestWings(situation);
    return Math.max(0, (missing * this.seconds) / dried);
  }

  private end(hasTakenOff: boolean) {
    const { notice } = this;
    if (notice?.stage === 'waiting' || notice?.stage === 'blocked') {
      this.onEnd(notice.reason, this.seconds, hasTakenOff);
      this.notice = null;
    }
    this.isWaiting = false;
    this.seconds = 0;
  }

  // ---- in the air ----

  private warnInFlight(self: SelfState, grounding: Grounding | null, isRaining: boolean) {
    if (grounding) {
      this.notice = { reason: grounding, stage: 'sinking', share: 0, seconds: 0, isRaining };
      return;
    }
    const isSoaked = isRaining && !(self.flags & Flag.sheltered);
    const left: [Grounding, number][] = [
      ['tired', self.energy / LOW.energy],
      ['wet', isSoaked ? (WET.grounds - self.wet) / (WET.grounds - LOW.wet) : 2],
      ['cold', (self.heat - HEAT.sustain) / LOW.heat],
    ];
    const known = this.notice?.stage === 'fading' ? this.notice.reason : null;
    const warning = left.find(([reason, share]) => share < (reason === known ? RELIEF : 1));
    this.notice = warning
      ? { reason: warning[0], stage: 'fading', share: clamp(warning[1]), seconds: 0, isRaining }
      : null;
  }
}
