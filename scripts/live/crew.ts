// The other players: real connections to the game server, each steered by a role. They know where the filmed player and
// the others of the crew are, and fly like somebody who holds the keys.
import { Mode } from '../../shared/actions.ts';
import { Button, Kind, MOVE } from '../../shared/constants.ts';
import { CLIMB_FACTOR } from '../../shared/move.ts';
import type { SelfState } from '../../shared/protocol.ts';
import { Actor, type Moves, type Role } from '../trailer/cast.ts';

/** Milliseconds between two moves of the crew. */
const INTERVAL_MS = 8;

export interface Spot {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
}
export type Target = () => Spot | null | undefined;

const STANDING: Moves = { x: 0, y: 0, z: 0 };
/** Condition of everybody at the beginning. */
export const FIT = { age: 22, energy: 95, hp: 100, heat: 36, nectar: 0, pollen: 0.5 };

const distanceTo = (self: SelfState, { x, y, z }: Spot) => Math.hypot(x - self.x, y - self.y, z - self.z);

/** The view from the player to a place. */
function viewTo(self: SelfState, { x, y, z }: Spot) {
  const [dx, dy, dz] = [x - self.x, y - self.y, z - self.z];
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

/** Flies to a place and moves on together with it. `haste`: how quickly a distance is made up (1/s). */
function flyTo(self: SelfState, spot: Spot, haste: number, most = 1): Moves {
  const spec = MOVE[self.kind]!;
  const [vx, vy, vz] = [
    (spot.vx ?? 0) + (spot.x - self.x) * haste,
    (spot.vy ?? 0) + (spot.y - self.y) * haste,
    (spot.vz ?? 0) + (spot.z - self.z) * haste,
  ];
  const isSprinting = Math.hypot(vx, vy, vz) > spec.cruise * 0.95;
  const speed = (isSprinting ? spec.sprint : spec.cruise) * self.speed;
  const wish = [(vx - self.windX) / speed, vy / (speed * CLIMB_FACTOR), (vz - self.windZ) / speed] as const;
  const length = Math.max(1, Math.hypot(...wish) / most);
  return {
    x: wish[0] / length,
    y: wish[1] / length,
    z: wish[2] / length,
    buttons: isSprinting ? Button.sprint : 0,
  };
}

/** Takes off when the bee stands somewhere. */
const rise = (self: SelfState): Moves | null =>
  self.mode === Mode.walk ? { x: 0, y: 1, z: 0, buttons: Button.up } : null;

export const roles = {
  stay: (): Role => () => STANDING,

  /** Keeps a place beside another player: ahead, up, right (cm), seen along the direction `yaw`. */
  escort(
    leader: Target,
    [ahead, up, right]: readonly [number, number, number],
    yaw: () => number,
    phase = 0,
    /** Where the player looks. */
    facing = yaw,
  ): Role {
    return (seconds, self) => {
      const spot = leader();
      if (!spot) return STANDING;
      const [aheadX, aheadZ] = [-Math.sin(yaw()), -Math.cos(yaw())];
      const sway = (speed: number) => Math.sin(seconds * speed + phase * 2.1);
      const place = {
        x: spot.x + aheadX * (ahead + sway(0.7)) - aheadZ * (right + 0.7 * sway(0.9)),
        y: spot.y + up + 0.7 * sway(1.3),
        z: spot.z + aheadZ * (ahead + sway(0.7)) + aheadX * (right + 0.7 * sway(0.9)),
        vx: spot.vx ?? 0,
        vy: (spot.vy ?? 0) * 0.6,
        vz: spot.vz ?? 0,
      };
      return rise(self) ?? { ...flyTo(self, place, 1.6), yaw: facing() };
    };
  },

  /** Flies to a place, or along behind somebody, and looks there or at something else. */
  go(target: Target, haste = 2.5, most = 1, sight = target): Role {
    return (_, self) => {
      const spot = target();
      return spot ? (rise(self) ?? { ...flyTo(self, spot, haste, most), ...viewTo(self, sight() ?? spot) }) : STANDING;
    };
  },

  /** Attacks again and again, from the side `angle` (radians). */
  strike(target: Target, angle: number, every = 1.1): Role {
    return (seconds, self) => {
      const spot = target();
      if (!spot) return STANDING;
      const isHornet = self.kind === Kind.hornet;
      const turn = angle + seconds * 0.5;
      const keep = isHornet ? 1.7 : 1.4;
      const beside = { ...spot, x: spot.x + keep * Math.cos(turn), z: spot.z + keep * Math.sin(turn), y: spot.y - 0.1 };
      const moves = rise(self) ?? { ...flyTo(self, beside, 5), ...viewTo(self, spot) };
      const isPressing = seconds % every < 0.12 && distanceTo(self, spot) < 4.5;
      return { ...moves, buttons: (moves.buttons ?? 0) | (isPressing ? Button.attack : 0) };
    };
  },

  /** Fights at one place against whoever comes near. */
  brawl(centre: Target, enemies: () => Target[], every = 0.9): Role {
    return (seconds, self) => {
      const middle = centre();
      if (!middle) return STANDING;
      const places = enemies().flatMap((enemy) => enemy() ?? []);
      places.sort((a, b) => distanceTo(self, a) - distanceTo(self, b));
      const [nearest] = places;
      const place = {
        x: middle.x + 5 * Math.sin(seconds * 1.9),
        y: middle.y + 1.5 * Math.sin(seconds * 2.7),
        z: middle.z + 5 * Math.cos(seconds * 1.5),
      };
      const moves = rise(self) ?? { ...flyTo(self, place, 2.6), ...(nearest ? viewTo(self, nearest) : {}) };
      const isBiting = nearest && distanceTo(self, nearest) < 3.6 && seconds % every < 0.12;
      return { ...moves, buttons: (moves.buttons ?? 0) | (isBiting ? Button.attack : 0) };
    };
  },

  /** Holds on to a hornet and heats it up. */
  cling(hornet: Target): Role {
    return (seconds, self) => {
      const spot = hornet();
      if (!spot) return STANDING;
      if (self.mode === Mode.cling) return { ...STANDING, buttons: Button.warm };
      const moves = rise(self) ?? { ...flyTo(self, spot, 5), ...viewTo(self, spot) };
      const isGrabbing = distanceTo(self, spot) < 3.6 && seconds % 0.3 < 0.2;
      return { ...moves, buttons: (moves.buttons ?? 0) | (isGrabbing ? Button.guard : 0) };
    };
  },

  /** Tears itself about while bees hold on to it. */
  writhe(centre: Target, biteEvery = 1.4, reach = 6): Role {
    return (seconds, self) => {
      const spot = centre();
      if (!spot) return STANDING;
      const place = {
        x: spot.x + reach * Math.sin(seconds * 1.7),
        y: spot.y + 2 * Math.sin(seconds * 2.3),
        z: spot.z + reach * Math.cos(seconds * 1.3),
      };
      const isBiting = seconds % biteEvery < 0.12;
      return {
        ...flyTo(self, place, 2.4),
        yaw: seconds * 1.2,
        buttons: (isBiting ? Button.attack : 0) | (self.mode === Mode.walk ? Button.up : 0),
      };
    };
  },
};

/** Everybody who can play a role: an actor without a screen, or a player whose screen is recorded. */
export interface Player {
  readonly name: string;
  readonly id: number;
  readonly self: SelfState | null;
  role: Role;
  send: (message: object) => unknown;
  command: (options: object) => unknown;
  signal: (number: number) => unknown;
  play: (seconds: number) => void;
  leave: () => unknown;
}

export class Crew {
  readonly actors = new Map<string, Player>();
  private readonly address: string;
  private timer: NodeJS.Timeout | undefined;

  constructor(address: string) {
    this.address = address;
  }

  /** Adds actors for everybody who is not there yet. */
  async add(names: readonly string[], kind = 0) {
    const missing = names.filter((name) => !this.actors.has(name));
    for (const actor of await Promise.all(missing.map((name) => Actor.enter(name, this.address, kind))))
      this.join(actor);
  }

  join(player: Player) {
    this.actors.set(player.name, player);
    player.command({ set: FIT, duty: 'free' });
    let last = performance.now();
    this.timer ??= setInterval(() => {
      const now = performance.now();
      for (const actor of this.actors.values()) actor.play((now - last) / 1000);
      last = now;
    }, INTERVAL_MS);
  }

  get(name: string): Player {
    const actor = this.actors.get(name);
    if (!actor) throw new Error(`Nobody is called ${name}`);
    return actor;
  }

  /** Where one of the crew is at the moment. */
  place(name: string): Target {
    return () => this.get(name).self;
  }

  /** Gives players experience, so that the league has a ranking. Points are stored when a player asks for the league. */
  async rank(experience: Record<string, number>) {
    for (const [name, gain] of Object.entries(experience)) this.get(name).command({ gain });
    await new Promise((resolve) => setTimeout(resolve, 200));
    for (const name of Object.keys(experience)) this.get(name).send({ t: 'ranking' });
  }

  /** `host` invites the others, and they accept. */
  async gather(host: string, guests: readonly string[]) {
    for (const guest of guests) {
      this.get(host).send({ t: 'party', do: 'invite', id: this.get(guest).id });
      await new Promise((resolve) => setTimeout(resolve, 300));
      this.get(guest).send({ t: 'party', do: 'accept' });
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  leave() {
    clearInterval(this.timer);
    for (const actor of this.actors.values()) actor.leave();
  }
}
