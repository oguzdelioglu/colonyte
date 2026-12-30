// One step of a single being: input, movement, fight, body and work.
import { Act, Mode } from '../../shared/actions.ts';
import { Btn, DASH, DT, Kind, MOVE } from '../../shared/constants.ts';
import { type MoveEnv, stepMove } from '../../shared/move.ts';
import type { NetInput } from '../../shared/protocol.ts';
import { Hit } from '../../shared/world.ts';
import { reach } from '../duty.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';
import { live } from '../life.ts';
import { continueDance, startDance } from './dance.ts';
import { park } from './departure.ts';
import { slideOutOfCell } from './placement.ts';

/** Bots think in every fourth tick, and work is chosen in every third. The id spreads this over the ticks. */
const THINK_TICKS = 4;
const CHOICE_TICKS = 3;
/** Input steps a player can save up after a delay. */
const MAX_INPUT_BUDGET = 10;
/** Without input for this long the bee stops, in seconds. */
const IDLE_SECONDS = 0.6;
/** Where a bee counts as outside. */
const OUTSIDE = 0.3;
/** How far from the ground a bee can stand up again, in cm. */
const STANDING_TOLERANCE = 0.35;

const ground = new Hit();

const standStill = (input: NetInput): NetInput => ({ ...input, wx: 0, wy: 0, wz: 0, btn: 0 });

export class EntStep {
  private game: Game;
  /** the same object is filled for every being */
  private moveEnv: MoveEnv;

  constructor(game: Game) {
    this.game = game;
    this.moveEnv = { world: game.world, speed: 1, windX: 0, windZ: 0, canFly: true, dash: 0 };
  }

  step(ent: Ent) {
    const { tick, acts } = this.game;
    if (ent.body.mode === Mode.dead) {
      this.stepBody(ent);
      ent.record(tick);
      return;
    }
    if (ent.bot) {
      this.stepBot(ent);
      if (ent.orphan > 0 && this.stepOrphan(ent)) return;
    } else if (ent.client) this.stepPlayer(ent);
    if (ent.gone) return;
    live(this.game, ent, DT);
    if (!ent.alive || ent.gone) return;
    if (ent.body.mode === Mode.down && ent.hp > 0 && ent.kind <= Kind.queen) this.standUp(ent);
    if (ent.body.mode === Mode.cell) slideOutOfCell(this.game, ent);
    if (ent.kind <= Kind.hornet) {
      if ((tick + ent.id) % CHOICE_TICKS === 0) acts.resolve(ent);
      acts.run(ent, DT);
    }
    ent.actT += DT;
    if (ent.actUntil > 0 && ent.actT > ent.actUntil) ent.setAct(Act.none);
    this.updateInside(ent);
    if (ent.client) reach(this.game, ent);
    ent.record(tick);
  }

  /** A dead body falls to the ground and disappears, but stays as long as its player looks at it. */
  private stepBody(ent: Ent) {
    stepMove(ent.body, ent.input, this.moveEnv, DT);
    ent.downT -= DT;
    if (ent.downT <= 0 && !ent.client) this.game.remove(ent);
    else ent.queue.length = 0;
  }

  private stepBot(ent: Ent) {
    if ((this.game.tick + ent.id) % THINK_TICKS === 0) ent.bot!.think(DT * THINK_TICKS);
    this.applyInput(ent, ent.input);
  }

  /** A bee without its player leaves the world at home or when the time is up. True when the step ends here. */
  private stepOrphan(ent: Ent): boolean {
    ent.orphan -= DT;
    if (ent.inside <= 0.8 && ent.orphan > 0) return false;
    if (ent.hp > 0) park(this.game, ent);
    return true;
  }

  /** Players advance by their own stream of inputs. The budget prevents speed cheats. */
  private stepPlayer(ent: Ent) {
    ent.budget = Math.min(ent.budget + 1, MAX_INPUT_BUDGET);
    let applied = 0;
    while (ent.queue.length && ent.budget >= 1) {
      const input = ent.queue.shift()!;
      this.move(ent, input);
      ent.ack = input.seq;
      ent.budget--;
      applied++;
      this.useButtons(ent);
    }
    ent.idle = applied ? 0 : ent.idle + DT;
    if (ent.idle > IDLE_SECONDS) this.applyInput(ent, standStill(ent.input));
  }

  private applyInput(ent: Ent, input: NetInput) {
    this.move(ent, input);
    this.useButtons(ent);
  }

  private move(ent: Ent, input: NetInput) {
    ent.prevBtn = ent.lastBtn;
    ent.lastBtn = input.btn;
    ent.input = input;
    // animals of the wild move on their own
    if (ent.kind > Kind.queen) return;
    const { game, moveEnv } = this;
    moveEnv.speed = ent.speed;
    moveEnv.canFly = ent.canFly;
    moveEnv.windX = game.sky.windX;
    moveEnv.windZ = game.sky.windZ;
    moveEnv.dash = ent.dash;
    const cooldownBefore = ent.body.dash;
    stepMove(ent.body, input, moveEnv, DT);
    const hasDashed = ent.body.dash > cooldownBefore;
    if (hasDashed) {
      ent.energy = Math.max(0, ent.energy - DASH.energy);
      game.count(ent, 'dash', 1);
    }
  }

  /** Dance and fight belong to the input step, so that no press of a button is lost. */
  private useButtons(ent: Ent) {
    const { mode } = ent.body;
    if (mode === Mode.dance) continueDance(this.game, ent);
    else if (ent.isBee && mode === Mode.walk && ent.pressed(Btn.dance)) startDance(this.game, ent);
    this.game.combat.step(ent, DT);
  }

  /** A rescued bee gets up as soon as it touches the ground. */
  private standUp({ body, kind }: Ent) {
    this.game.world.nearest(body.x, body.y, body.z, ground);
    if (ground.d < MOVE[kind]!.stand + STANDING_TOLERANCE) body.mode = Mode.walk;
  }

  private updateInside(ent: Ent) {
    const { game } = this;
    const { x, y, z } = ent.body;
    const before = ent.inside;
    ent.inside = Math.max(game.world.inHive(x, y, z), game.world.inNest(x, y, z));
    const hasLeft = before > OUTSIDE && ent.inside <= OUTSIDE;
    if (hasLeft && !ent.bot) game.count(ent, 'exit', 1);
  }
}
