// One step of a single being: input, movement, fight, body and work.
import { Act, Mode } from '../../shared/actions.ts';
import { Button, DASH, DT, Kind, MOVE } from '../../shared/constants.ts';
import { type MoveEnv, stepMove } from '../../shared/move.ts';
import type { NetInput } from '../../shared/protocol.ts';
import { Hit } from '../../shared/world.ts';
import { reach } from '../duty.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { live } from '../life.ts';
import { continueDance, startDance } from './dance.ts';
import { hasArrived, park } from './departure.ts';
import { climbOutOfCell } from './placement.ts';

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

export class EntityStep {
  private game: Game;
  /** the same object is filled for every being */
  private moveEnv: MoveEnv;

  constructor(game: Game) {
    this.game = game;
    this.moveEnv = { world: game.world, speed: 1, windX: 0, windZ: 0, canFly: true, dash: 0, isTwice: false };
  }

  step(entity: Entity) {
    const { tick, acts } = this.game;
    if (entity.body.mode === Mode.dead) {
      this.stepBody(entity);
      entity.record(tick);
      return;
    }
    if (entity.bot) {
      this.stepBot(entity);
      if (entity.owner && this.stepOrphan(entity)) return;
    } else if (entity.client) this.stepPlayer(entity);
    if (entity.gone) return;
    live(this.game, entity, DT);
    if (!entity.alive || entity.gone) return;
    if (entity.body.mode === Mode.down && entity.hp > 0 && entity.kind <= Kind.queen) this.standUp(entity);
    if (entity.body.mode === Mode.cell) climbOutOfCell(this.game, entity);
    if (entity.kind <= Kind.hornet) {
      if ((tick + entity.id) % CHOICE_TICKS === 0) acts.resolve(entity);
      acts.run(entity, DT);
    }
    entity.actSeconds += DT;
    if (entity.actUntil > 0 && entity.actSeconds > entity.actUntil) entity.setAct(Act.none);
    this.updateInside(entity);
    if (entity.client) reach(this.game, entity);
    entity.record(tick);
  }

  /** A dead body falls to the ground and disappears, but stays as long as its player looks at it. */
  private stepBody(entity: Entity) {
    stepMove(entity.body, entity.input, this.moveEnv, DT);
    entity.downSeconds -= DT;
    if (entity.downSeconds <= 0 && !entity.client) this.game.remove(entity);
    else entity.queue.length = 0;
  }

  private stepBot(entity: Entity) {
    if ((this.game.tick + entity.id) % THINK_TICKS === 0) entity.bot!.think(DT * THINK_TICKS);
    this.applyInput(entity, entity.input);
  }

  /** A bee without its player leaves the world at home or when the time is up. True when the step ends here. */
  private stepOrphan(entity: Entity): boolean {
    entity.orphan -= DT;
    if (!hasArrived(this.game, entity)) return false;
    park(this.game, entity);
    return true;
  }

  /** Players advance by their own stream of inputs. The budget prevents speed cheats. */
  private stepPlayer(entity: Entity) {
    entity.budget = Math.min(entity.budget + 1, MAX_INPUT_BUDGET);
    let applied = 0;
    while (entity.queue.length && entity.budget >= 1) {
      const input = entity.queue.shift()!;
      this.move(entity, input);
      entity.ack = input.seq;
      entity.budget--;
      applied++;
      this.useButtons(entity);
    }
    entity.idle = applied ? 0 : entity.idle + DT;
    const isAbsent = entity.idle > IDLE_SECONDS;
    if (isAbsent) this.applyInput(entity, standStill(entity.input));
    entity.countInputs(isAbsent ? 1 : applied);
  }

  private applyInput(entity: Entity, input: NetInput) {
    this.move(entity, input);
    this.useButtons(entity);
  }

  private move(entity: Entity, input: NetInput) {
    entity.prevBtn = entity.lastBtn;
    entity.lastBtn = input.btn;
    entity.input = input;
    if (entity.pressed(Button.use)) entity.usedAt = this.game.tick;
    // animals of the wild move on their own
    if (entity.kind > Kind.queen) return;
    const { game, moveEnv } = this;
    moveEnv.speed = entity.speed;
    moveEnv.canFly = entity.canFly;
    moveEnv.windX = entity.isInLee ? 0 : game.sky.windX;
    moveEnv.windZ = entity.isInLee ? 0 : game.sky.windZ;
    moveEnv.dash = entity.dash;
    moveEnv.isTwice = entity.canDashTwice;
    const cooldownBefore = entity.body.dash;
    stepMove(entity.body, input, moveEnv, DT);
    const hasDashed = entity.body.dash > cooldownBefore;
    if (hasDashed) {
      entity.energy = Math.max(0, entity.energy - DASH.energy);
      game.count(entity, 'dash', 1);
    }
  }

  /** Dance and fight belong to the input step, so that no press of a button is lost. */
  private useButtons(entity: Entity) {
    const { mode } = entity.body;
    if (mode === Mode.dance) continueDance(this.game, entity);
    else if (entity.isBee && mode === Mode.walk && entity.pressed(Button.dance)) startDance(this.game, entity);
    this.game.combat.step(entity, DT);
  }

  /** A rescued bee gets up as soon as it touches the ground. */
  private standUp({ body, kind }: Entity) {
    this.game.world.nearest(body.x, body.y, body.z, ground);
    if (ground.d < MOVE[kind]!.stand + STANDING_TOLERANCE) body.mode = Mode.walk;
  }

  private updateInside(entity: Entity) {
    const { game } = this;
    const { x, y, z } = entity.body;
    const before = entity.inside;
    entity.inside = Math.max(game.world.inHive(x, y, z), game.world.inNest(x, y, z));
    const hasLeft = before > OUTSIDE && entity.inside <= OUTSIDE;
    if (hasLeft && !entity.bot) game.count(entity, 'exit', 1);
  }
}
