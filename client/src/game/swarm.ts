// The swarm that moves out with the old queen: bees pour out of the entrance, hang around her on the bark like a beard, fly
// with her and stream into the hollow tree. Only the queen is real. All others exist only in this client, like the bees of
// `ambient.ts`. Most of them are small pictures (`world/swarm-cloud.ts`), with some models among them for the near view.

import { Act, Mode } from '../../../shared/actions.ts';
import { Kind, MOVE } from '../../../shared/constants.ts';
import { type Hollow, hollowsOf, type SwarmStage } from '../../../shared/hollows.ts';
import { HIVE } from '../../../shared/world.ts';
import { type Actor, SPECIES } from '../bee/crew.ts';
import { clamp, damp, TAU } from '../engine/math.ts';
import type { MeadowEvent } from '../net/messages.ts';
import type { GameClient } from './game.ts';

type Vec3 = [x: number, y: number, z: number];
/** `home`: the queen is dead or has turned around, and all fly back. */
type Stage = SwarmStage | 'home';

/** A model among the bees of the swarm. */
interface Member {
  actor: Actor;
  /** Speed and start of its circles around the queen, and how far they reach, 0..1. */
  paces: Vec3;
  phases: Vec3;
  reach: number;
  /** So many seconds it flies behind her. */
  lag: number;
  /** 0..1: when it is its turn to come out and to go in. */
  turn: number;
  /** Its seat in the beard: 0 in the middle, 1 at the rim, the angle there, and the direction in which it looks. */
  order: number;
  angle: number;
  heading: number;
  act: number;
  isOut: boolean;
  isSeated: boolean;
  place: Vec3;
  velocity: Vec3;
  /** Last horizontal direction of the flight. */
  forwardX: number;
  forwardZ: number;
}

/** Where the queen sits on the bark, and the directions out of it, up and to the side. */
interface Seat {
  place: Vec3;
  out: Vec3;
  up: Vec3;
  side: Vec3;
  /** since she sat down */
  seconds: number;
}

/** Models by quality. */
const MODELS: Record<string, number> = { high: 72, mid: 44 };
const FEW_MODELS = 22;
/** Further from the camera than this there are only pictures (cm). */
const MODEL_RANGE = 380;
/** A bee that is further away from its place than this begins there anew (cm). */
const LOST = 170;

/** Seconds in which all come out, sit down, take off and go in. */
const EXIT_SECONDS = 13;
const SETTLE_SECONDS = 14;
const TAKE_OFF_SECONDS = 2.6;
const ENTER_SECONDS = 8;
/** After this time the last ones are gone; they fade at the end. */
const LAST_SECONDS = 15;
const FADE_SECONDS = 1.5;

/** Radius of the cloud (cm). */
const SPREAD = 18;
const SPREAD_AT_HOLE = 9;
/** Middle of the cloud: in front of the entrance, in front of the bark, in front of the hole (cm). */
const MEETING_DISTANCE = 34;
const MEETING_LIFT = 15;
const OFF_BARK = 15;
const OFF_HOLE = 13;
/** How fast it moves there (cm/s). With the queen it flies as fast as she does. */
const MIDDLE_SPEED = 60;

/** Share of the bees that hang in the beard in the end; the others keep flying. */
const SETTLED = 0.72;
/** The seats of the models reach a little further, so that some of them stay in the air. */
const LAST_ORDER = 0.84;
/** Half sizes of the whole beard at full quality: to the side, upwards, out of the bark (cm). */
const BEARD_SIZE: Vec3 = [7.6, 13, 4.2];
/** The queen sits so far below its upper rim, and the models so far above the pictures (cm). */
const BELOW_RIM = 1.6;
const MODEL_LIFT = 0.55;
/** So near to its seat a bee sits down (cm). */
const SEATED = 1.1;

/** Pull towards the place in the cloud, and what slows a bee down. */
const PULL = 30;
const BRAKE = 9;
const MAX_SPEED = 150;
/** Speed on the way into the tree or back into the hive, and how near they get before they are inside (cm). */
const HOMING_SPEED = 62;
const INSIDE = 3.5;
/** Keeps so much distance from the player (cm). */
const ROOM_FOR_PLAYER = 4;

/** Two places of the way of the queen that are remembered are so far apart (s). */
const TRAIL_STEP = 0.25;
const TRAIL_LENGTH = 14;
/** Seconds between the points of the way that the pictures get. */
const CLOUD_LAG = 0.4;
/** Apart from those of all other bees in this client. */
const SEED = 300;
const PASTIMES = [Act.none, Act.none, Act.fan, Act.none, Act.groom, Act.none];
const STAND = MOVE[Kind.bee]!.stand;
const GOLDEN_ANGLE = 2.39996;

const random = Math.random;
const between = (low: number, high: number) => low + random() * (high - low);

export class Swarm {
  private readonly game: GameClient;
  private members: Member[] = [];
  private stage: Stage | null = null;
  private stageSeconds = 0;
  /** Seconds since the first bees came out. */
  private seconds = 0;
  private queenId = 0;
  /** Where the server saw her last; she may be out of sight. */
  private reported: Vec3 = [0, 0, 0];
  private hollow: Hollow | null = null;
  /** The queen, or where the bees meet: now and in the last seconds. */
  private readonly trail: Vec3[] = [];
  private sinceTrailStep = 0;
  /** While the queen rests. */
  private seat: Seat | null = null;

  constructor(game: GameClient) {
    this.game = game;
    game.net.listen('event', (event) => this.follow(event));
    game.net.listen('evend', ({ k, ok }) => {
      if (k === 'exodus' && this.stage) this.enter(ok ? 'arrived' : 'home');
    });
  }

  private follow({ k, id, at, stage, to }: MeadowEvent) {
    if (k !== 'exodus' || !stage) return;
    this.queenId = id ?? 0;
    this.reported = [at[0]!, at[1]!, at[2]!];
    if (to) this.hollow = this.hollowAt(to);
    if (stage === this.stage) return;
    if (!this.stage) this.gatherMembers(stage === 'leaving');
    this.enter(stage);
  }

  private enter(stage: Stage) {
    this.stage = stage;
    this.stageSeconds = 0;
  }

  private hollowAt([x, y, z]: readonly number[]): Hollow {
    const distanceTo = (hollow: Hollow) => Math.hypot(hollow.x - x!, hollow.y - y!, hollow.z - z!);
    return hollowsOf(this.game.world).reduce((best, hollow) => (distanceTo(hollow) < distanceTo(best) ? hollow : best));
  }

  /** The models are made for the first swarm and used again. isStart: they come out of the entrance one after the other. */
  private gatherMembers(isStart: boolean) {
    const { crew, quality, scene } = this.game;
    const count = MODELS[quality.name] ?? FEW_MODELS;
    for (let i = this.members.length; i < count; i++)
      this.members.push(newMember(crew.actor(SPECIES.bee, SEED + i * 1.37), i, count));
    for (const member of this.members) {
      member.isOut = !isStart;
      member.isSeated = false;
      member.place = [0, -9999, 0];
      member.actor.opacity = 0;
      member.actor.see = 0;
    }
    this.seconds = isStart ? 0 : EXIT_SECONDS;
    this.trail.length = 0;
    this.seat = null;
    scene.swarm.share = 0;
    scene.swarm.settled = 0;
  }

  private get isEnding() {
    return this.stage === 'arrived' || this.stage === 'home';
  }

  // ---- every frame ----

  update(dt: number, isVisible: boolean) {
    const { stage, game } = this;
    if (!stage) return;
    this.stageSeconds += dt;
    this.seconds += dt;
    if (this.isEnding && this.stageSeconds > LAST_SECONDS) {
      this.stage = null;
      game.scene.swarm.share = 0;
      return;
    }
    this.findSeat(dt);
    this.moveMiddle(dt);
    this.shapeCloud(dt);
    this.shapeBeard(dt);
    const { pos } = game.cam.cam;
    const [x, y, z] = this.trail[0]!;
    if (!isVisible || Math.hypot(x - pos.x, y - pos.y, z - pos.z) > MODEL_RANGE) return;
    for (const member of this.members) this.moveMember(member, stage, dt);
  }

  /** The beard hangs where the queen sits down on the bark. */
  private findSeat(dt: number) {
    const queen = this.stage === 'gathering' ? this.game.seen(this.queenId) : null;
    if (this.stage !== 'gathering') this.seat = null;
    if (this.seat) this.seat.seconds += dt;
    if (this.seat || !queen || queen.mode !== Mode.walk) return;
    const { nx, ny, nz } = queen;
    const upLength = Math.hypot(nx * ny, 1 - ny * ny, nz * ny) || 1;
    const up: Vec3 = [(-nx * ny) / upLength, (1 - ny * ny) / upLength, (-nz * ny) / upLength];
    const stand = MOVE[Kind.queen]!.stand;
    this.seat = {
      place: [queen.x - nx * stand, queen.y - ny * stand, queen.z - nz * stand],
      out: [nx, ny, nz],
      up,
      side: [up[1] * nz - up[2] * ny, up[2] * nx - up[0] * nz, up[0] * ny - up[1] * nx],
      seconds: 0,
    };
  }

  // ---- the cloud ----

  /** The middle of the cloud: in front of the entrance, then the queen, then the hole, or the entrance again. */
  private wantedMiddle(): Vec3 {
    const { stage, hollow, game } = this;
    if (stage === 'arrived' && hollow) {
      const { x, y, z, nx, ny, nz } = hollow;
      return [x + nx * OFF_HOLE, y + ny * OFF_HOLE, z + nz * OFF_HOLE];
    }
    if (stage === 'home' || stage === 'leaving') {
      const [x, y, z] = game.world.gate(MEETING_DISTANCE) as Vec3;
      return [x, y + MEETING_LIFT, z];
    }
    const queen = game.seen(this.queenId);
    const [x, y, z] = queen ? [queen.x, queen.y, queen.z] : this.reported;
    if (stage !== 'gathering') return [x, y, z];
    const [outX, , outZ] = awayFromTrunk(x, z);
    return [x + outX * OFF_BARK, y, z + outZ * OFF_BARK];
  }

  private moveMiddle(dt: number) {
    const { trail } = this;
    const wanted = this.wantedMiddle();
    const middle = trail[0];
    if (!middle) {
      for (let i = 0; i < TRAIL_LENGTH; i++) trail.push([...wanted]);
      return;
    }
    const isWithQueen = this.stage === 'flying';
    const far = distance(wanted, middle);
    const share = isWithQueen ? damp(12, dt) : Math.min(damp(1.3, dt), (MIDDLE_SPEED * dt) / (far || 1));
    for (let axis = 0; axis < 3; axis++) middle[axis]! += (wanted[axis]! - middle[axis]!) * share;
    this.sinceTrailStep += dt;
    if (this.sinceTrailStep < TRAIL_STEP) return;
    this.sinceTrailStep = Math.min(this.sinceTrailStep - TRAIL_STEP, TRAIL_STEP);
    const last = trail.pop()!;
    for (let axis = 0; axis < 3; axis++) last[axis] = middle[axis]!;
    trail.splice(1, 0, last);
  }

  /** Where the middle was so many seconds ago. */
  private middleBefore(seconds: number): Vec3 {
    const { trail, sinceTrailStep } = this;
    const at = seconds < sinceTrailStep ? seconds / sinceTrailStep : 1 + (seconds - sinceTrailStep) / TRAIL_STEP;
    const index = Math.min(Math.floor(at), TRAIL_LENGTH - 2);
    const share = Math.min(1, at - index);
    const [x, y, z] = trail[index]!;
    const [lastX, lastY, lastZ] = trail[index + 1]!;
    return [x + (lastX - x) * share, y + (lastY - y) * share, z + (lastZ - z) * share];
  }

  private shapeCloud(dt: number) {
    const { swarm: cloud } = this.game.scene;
    const { stage, hollow } = this;
    if (this.isEnding) {
      const seconds = stage === 'arrived' ? ENTER_SECONDS : LAST_SECONDS * 0.7;
      cloud.share = Math.min(cloud.share, 1 - clamp(this.stageSeconds / seconds));
    } else cloud.share = Math.min(clamp(this.seconds / EXIT_SECONDS), cloud.share + dt / 2);
    cloud.spread += ((stage === 'arrived' ? SPREAD_AT_HOLE : SPREAD) - cloud.spread) * damp(0.9, dt);
    for (let i = 0; i < cloud.trail.length / 3; i++) cloud.trail.set(this.middleBefore(i * CLOUD_LAG), i * 3);
    const [x, , z] = this.trail[0]!;
    if (stage === 'arrived' && hollow) cloud.away = [hollow.nx, hollow.ny, hollow.nz];
    else cloud.away = stage === 'gathering' ? awayFromTrunk(x, z) : [0, 0, 0];
  }

  // ---- the beard ----

  /** It grows downwards from the queen. When she flies, the bees at the rim follow first. */
  private shapeBeard(dt: number) {
    const { swarm: cloud } = this.game.scene;
    const { seat } = this;
    if (!seat) {
      cloud.settled = Math.max(0, cloud.settled - (SETTLED * dt) / TAKE_OFF_SECONDS);
      return;
    }
    cloud.settled = Math.min(SETTLED, cloud.settled + (SETTLED * dt) / SETTLE_SECONDS);
    const size = BEARD_SIZE.map((value) => value * cloud.beardScale) as Vec3;
    const below = Math.max(0, Math.sqrt(cloud.settled) * size[1] - BELOW_RIM);
    const { place, out, up, side } = seat;
    const middle: Vec3 = [place[0] - up[0] * below, place[1] - up[1] * below, place[2] - up[2] * below];
    cloud.beard = { middle, out, up, side, size };
  }

  /** Place and direction of a seat on the beard, as in the shader of the pictures. */
  private seatOf({ order, angle }: Member): { place: Vec3; out: Vec3 } {
    const { settled, beard } = this.game.scene.swarm;
    const { middle, out, up, side, size } = beard;
    const [width, height, depth] = size;
    const edge = Math.sqrt(settled);
    const lift = Math.sqrt(Math.max(0, 1 - order / Math.max(settled, 1e-3))) * edge;
    const across = Math.cos(angle) * Math.sqrt(order);
    const along = Math.sin(angle) * Math.sqrt(order);
    const mix = (toSide: number, upwards: number, outwards: number): Vec3 => [
      side[0] * toSide + up[0] * upwards + out[0] * outwards,
      side[1] * toSide + up[1] * upwards + out[1] * outwards,
      side[2] * toSide + up[2] * upwards + out[2] * outwards,
    ];
    const normal = mix(across / width, along / height, (lift + 0.3) / depth);
    const length = Math.hypot(...normal);
    const [x, y, z] = mix(across * width, along * height, MODEL_LIFT + lift * depth);
    const [nx, ny, nz] = [normal[0] / length, normal[1] / length, normal[2] / length];
    return {
      place: [middle[0] + x + nx * STAND, middle[1] + y + ny * STAND, middle[2] + z + nz * STAND],
      out: [nx, ny, nz],
    };
  }

  /** Flies to its seat and sits down. */
  private settle(member: Member, dt: number) {
    if (!member.isSeated) {
      const { place } = this.seatOf(member);
      if (distance(member.place, place) > LOST) member.place = place;
      if (distance(member.place, place) > SEATED) {
        this.fly(member, place, dt, MAX_SPEED, 0.25);
        return;
      }
      member.isSeated = true;
      member.act = PASTIMES[Math.floor(random() * PASTIMES.length)]!;
    }
    this.sit(member, dt);
  }

  private sit(member: Member, dt: number) {
    const { place, out } = this.seatOf(member);
    const { up, side } = this.game.scene.swarm.beard;
    const share = damp(9, dt);
    for (let axis = 0; axis < 3; axis++) member.place[axis]! += (place[axis]! - member.place[axis]!) * share;
    const heading = member.heading + 0.22 * Math.sin(this.game.time * 0.5 * member.paces[0] + member.phases[1]);
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const head: Vec3 = [up[0] * cos + side[0] * sin, up[1] * cos + side[1] * sin, up[2] * cos + side[2] * sin];
    const rise = head[0] * out[0] + head[1] * out[1] + head[2] * out[2];
    for (let axis = 0; axis < 3; axis++) head[axis]! -= out[axis]! * rise;
    const length = Math.hypot(...head) || 1;
    const { input } = member.actor;
    [input.ux, input.uy, input.uz] = out;
    input.fx = head[0] / length;
    input.fy = head[1] / length;
    input.fz = head[2] / length;
    input.mode = Mode.walk;
    input.act = member.act;
    input.actT += dt;
    input.vx = 0;
    input.vy = 0;
    input.vz = 0;
    input.secondsToLanding = 0;
    const [ux, uy, uz] = out;
    this.draw(member, dt, (x, y, z, foot) => {
      const above = (x - input.x) * ux + (y - input.y) * uy + (z - input.z) * uz + STAND;
      foot[0] = x - ux * above;
      foot[1] = y - uy * above;
      foot[2] = z - uz * above;
      foot[3] = ux;
      foot[4] = uy;
      foot[5] = uz;
    });
  }

  private takeOff(member: Member) {
    const { ux, uy, uz } = member.actor.input;
    member.isSeated = false;
    member.velocity = [ux * 30 + between(-9, 9), uy * 30 + between(4, 22), uz * 30 + between(-9, 9)];
  }

  // ---- a single bee ----

  private moveMember(member: Member, stage: Stage, dt: number) {
    if (!member.isOut) {
      if (this.isEnding || this.seconds < member.turn * EXIT_SECONDS) return;
      this.comeOut(member);
    }
    const hasSeat = this.game.scene.swarm.settled * 1.09 > member.order + 0.04;
    if (hasSeat) {
      this.settle(member, dt);
      return;
    }
    if (member.isSeated) this.takeOff(member);
    const isGoingIn = stage === 'home' || (stage === 'arrived' && this.stageSeconds > member.turn * ENTER_SECONDS);
    if (isGoingIn) this.goIn(member, stage, dt);
    else this.followMiddle(member, dt);
  }

  private comeOut(member: Member) {
    const [x, y, z] = this.game.world.gate(-4) as Vec3;
    member.isOut = true;
    member.place = [x + between(-2, 2), y + between(-1.5, 2), z];
    member.velocity = [between(-12, 12), between(0, 14), between(30, 50)];
    member.actor.opacity = 0;
    member.actor.anim.reset();
  }

  private followMiddle(member: Member, dt: number) {
    const target = this.placeInCloud(member);
    if (distance(member.place, target) > LOST) {
      // it was out of sight for a while, or the player has come only now
      member.place = target;
      member.velocity = [0, 0, 0];
      member.actor.opacity = 0;
      member.actor.anim.reset();
    }
    this.fly(member, target, dt, MAX_SPEED, 9);
  }

  /** Into the hole of the hollow tree, or back through the entrance of the hive. */
  private goIn(member: Member, stage: Stage, dt: number) {
    const { hollow } = this;
    const isAtTree = stage === 'arrived' && hollow !== null;
    const target = isAtTree ? ([hollow.x, hollow.y, hollow.z] as Vec3) : (this.game.world.gate(-2) as Vec3);
    if (distance(member.place, target) < INSIDE) member.isOut = false;
    else this.fly(member, target, dt, HOMING_SPEED, 2.5);
  }

  private placeInCloud({ paces, phases, reach, lag }: Member): Vec3 {
    const { time, world, scene } = this.game;
    const { spread, away } = scene.swarm;
    const [paceX, paceY, paceZ] = paces;
    const [phaseX, phaseY, phaseZ] = phases;
    const radius = spread * (0.25 + 0.75 * reach) * 0.8;
    let x = (Math.sin(time * paceX + phaseX) + 0.35 * Math.sin(time * paceY * 2.3 + phaseZ)) * radius;
    let y = (0.72 * Math.sin(time * paceY + phaseY) + 0.25 * Math.sin(time * paceZ * 2.1 + phaseX)) * radius;
    let z = (Math.cos(time * paceZ + phaseZ) + 0.35 * Math.cos(time * paceX * 1.9 + phaseY)) * radius;
    // nobody flies into the trunk
    const depth = x * away[0] + y * away[1] + z * away[2];
    if (depth < 0) {
      x -= 2 * depth * away[0];
      y -= 2 * depth * away[1];
      z -= 2 * depth * away[2];
    }
    const [middleX, middleY, middleZ] = this.middleBefore(lag);
    const ground = world.height(middleX + x, middleZ + z) + 5;
    return [middleX + x, Math.max(middleY + y, ground), middleZ + z];
  }

  private fly(member: Member, target: Vec3, dt: number, maxSpeed: number, secondsToLanding: number) {
    const { place, velocity } = member;
    for (let axis = 0; axis < 3; axis++)
      velocity[axis]! += ((target[axis]! - place[axis]!) * PULL - velocity[axis]! * BRAKE) * dt;
    this.makeRoom(member, dt);
    const limit = Math.min(1, maxSpeed / (Math.hypot(...velocity) || 1));
    for (let axis = 0; axis < 3; axis++) {
      velocity[axis]! *= limit;
      place[axis]! += velocity[axis]! * dt;
    }
    const [vx, vy, vz] = velocity;
    const level = Math.hypot(vx, vz);
    if (level > 4) {
      const share = damp(7, dt);
      member.forwardX += (vx / level - member.forwardX) * share;
      member.forwardZ += (vz / level - member.forwardZ) * share;
    }
    const length = Math.hypot(member.forwardX, member.forwardZ) || 1;
    const { input } = member.actor;
    input.mode = Mode.fly;
    input.act = Act.none;
    input.ux = 0;
    input.uy = 1;
    input.uz = 0;
    input.fx = member.forwardX / length;
    input.fy = 0;
    input.fz = member.forwardZ / length;
    input.vx = vx;
    input.vy = vy;
    input.vz = vz;
    input.secondsToLanding = secondsToLanding;
    this.draw(member, dt, null);
  }

  /** The player has to see where the way goes. */
  private makeRoom({ place, velocity }: Member, dt: number) {
    const { x, y, z } = this.game.predictor.view;
    const offset: Vec3 = [place[0] - x, place[1] - y, place[2] - z];
    const far = Math.hypot(...offset);
    if (far > ROOM_FOR_PLAYER || far < 1e-3) return;
    for (let axis = 0; axis < 3; axis++) velocity[axis]! += (offset[axis]! / far) * (ROOM_FOR_PLAYER - far) * 260 * dt;
  }

  private draw(
    { actor, place }: Member,
    dt: number,
    ground: ((x: number, y: number, z: number, out: number[]) => void) | null,
  ) {
    const { crew, time } = this.game;
    const { input } = actor;
    [input.x, input.y, input.z] = place;
    input.inside = 0;
    const isFading = this.isEnding && this.stageSeconds > LAST_SECONDS - FADE_SECONDS;
    actor.opacity = clamp(actor.opacity + (isFading ? -dt / FADE_SECONDS : dt * 1.4));
    crew.add(actor, dt, time, ground);
  }
}

function newMember(actor: Actor, index: number, count: number): Member {
  const direction = random() * TAU;
  actor.input.age = 0.2 + random() * 0.6;
  actor.input.nectar = 1;
  return {
    actor,
    paces: [between(0.8, 2.3), between(0.8, 2.3), between(0.8, 2.3)],
    phases: [random() * TAU, random() * TAU, random() * TAU],
    reach: Math.sqrt(random()),
    lag: random() ** 2 * 2.6,
    turn: random(),
    // the seats lie like the seeds of a sunflower, which fills the beard evenly
    order: ((index + 0.5) / count) * LAST_ORDER,
    angle: index * GOLDEN_ANGLE + 0.7,
    heading: between(-0.8, 0.8),
    act: Act.none,
    isOut: false,
    isSeated: false,
    place: [0, -9999, 0],
    velocity: [0, 0, 0],
    forwardX: Math.cos(direction),
    forwardZ: Math.sin(direction),
  };
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Horizontal direction from the trunk of the hive tree to a place. */
function awayFromTrunk(x: number, z: number): Vec3 {
  const length = Math.hypot(x - HIVE.x, z - HIVE.z) || 1;
  return [(x - HIVE.x) / length, 0, (z - HIVE.z) / length];
}
