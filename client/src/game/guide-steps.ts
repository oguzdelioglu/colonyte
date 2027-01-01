// The next step of every task: what to do, and where.

import { Mode } from '../../../shared/actions.ts';
import { Cell, cellLevel, cellType, neighbors } from '../../../shared/comb.ts';
import { Kind } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import { EntFlag, Flag, type SelfState } from '../../../shared/protocol.ts';
import { HIVE, POND, type World } from '../../../shared/world.ts';
import { type MessageKey, NO_LESSON } from '../i18n/index.ts';
import type { Duty } from '../net/messages.ts';
import type { Net, Remote, Sample } from '../net/net.ts';
import { type Finder, type Food, latestSample, type SkipFlower, type Vec3 } from './guide-finder.ts';
import { KIND_OF, QUARRY, type ThreatKind } from './threat.ts';

/** Colour of the marker. */
export const Tone = { honey: 0, urgent: 1, water: 2 } as const;

/** The current step of a task. */
export interface Step {
  messageKey: MessageKey;
  /** Where to go. */
  target: Vec3 | null;
  /** Radius of the area around it, 0 for a single point. */
  radius: number;
  /** Id of the bee or animal. */
  targetId?: number;
  /** Cells that glow: type, lowest and highest level, number of the best one. */
  wantedCells?: [number, number, number, number];
  flower?: number;
  cell?: number;
  tone?: number;
  /** Animal to look for. */
  foe?: ThreatKind;
}

export interface StepContext {
  duty: Duty;
  body: Body;
  self: SelfState;
  /** In the hive or the nest. */
  isInside: boolean;
  world: World;
  net: Net;
  finder: Finder;
  /** Flowers visited during this task. */
  visited: readonly number[];
  /** The bee knows a flower patch to dance for. */
  hasPatch: boolean;
}

const MAX_LEVEL = 15;
/** Cells with a larva up to this level can still be fed. */
const MAX_LARVA_LEVEL = 11;
/** Nectar from this level on can be turned into honey. */
const MIN_RIPE_LEVEL = 8;
/** Honey cells with less are not worth a robbery. */
const MIN_LOOT_LEVEL = 3;
/** Away from the entrance, where the guards stand. */
const isDeepInside = (z: number) => z < HIVE.z + 34;
/** Bees further away from the entrance are no longer marked as prey. */
const PREY_RANGE = 170;

/** Finds the next step, or null when there is nothing to show. */
export function planStep(context: StepContext): Step | null {
  if (context.self.mode === Mode.cell) return { messageKey: 'steps.emerge', target: null, radius: 0 };
  const plan = Object.hasOwn(PLANS, context.duty.k) ? PLANS[context.duty.k] : undefined;
  return plan ? plan(context) : null;
}

// ---- building blocks ----

const isHornet = ({ self }: StepContext) => self.kind === Kind.hornet;

const leaveHive = ({ world }: StepContext): Step => ({
  messageKey: 'steps.leaveHive',
  target: world.gate(-8),
  radius: 0,
});
const leaveNest = ({ finder }: StepContext): Step => ({
  messageKey: 'steps.leaveNest',
  target: finder.nest(),
  radius: 0,
});
const leaveHome = (context: StepContext) => (isHornet(context) ? leaveNest(context) : leaveHive(context));
const goHome = (context: StepContext): Step => ({
  messageKey: isHornet(context) ? 'steps.goToHive' : 'steps.goHome',
  target: context.world.gate(10),
  radius: 15,
});

/** To the place that the server has given for the task. */
const goToSite = ({ duty }: StepContext, messageKey: MessageKey, tone: number = Tone.honey): Step => ({
  messageKey,
  target: duty.at ? [duty.at[0], duty.at[1], duty.at[2]] : null,
  radius: duty.at?.[3] ?? 0,
  tone,
});

/** A task outside the hive that takes place at its site. */
const atSite = (messageKey: MessageKey) => (context: StepContext) =>
  context.isInside ? leaveHive(context) : goToSite(context, messageKey);

const cellStep = (
  { finder }: StepContext,
  messageKey: MessageKey,
  cell: number,
  type: number,
  lowest = 0,
  highest = MAX_LEVEL,
): Step => ({
  messageKey,
  target: finder.cellPoint(cell),
  radius: 0,
  wantedCells: [type, lowest, highest, cell],
  cell,
});

/** The nearest cell of a type with at least `lowest` levels. */
const nearestCell = ({ finder, body }: StepContext, type: number, lowest = 0) =>
  finder.cell(body, (cell) => (cellType(cell) === type && cellLevel(cell) >= lowest ? 1 : 0));

function flowerStep(
  context: StepContext,
  food: Food,
  messageKey: MessageKey = 'steps.flower',
  skip?: SkipFlower,
): Step {
  const { finder, body, world } = context;
  finder.currentFlower = finder.flower(body, food, skip);
  const flower = world.flowers[finder.currentFlower];
  if (!flower) return { messageKey, target: null, radius: 0, flower: undefined };
  return {
    messageKey,
    target: [flower.x, flower.y + flower.radius * 0.3 + 1.2, flower.z],
    radius: 20,
    flower: flower.id,
  };
}

const visitFlower = (context: StepContext, food: Food, messageKey?: MessageKey, skip?: SkipFlower) =>
  context.isInside ? leaveHive(context) : flowerStep(context, food, messageKey, skip);

const beeStep = (messageKey: MessageKey, found: { id: number; point: Vec3 } | null): Step => ({
  messageKey,
  target: found?.point ?? null,
  radius: 0,
  targetId: found?.id,
});

/** To a cell with room for nectar or pollen. Nectar may also go on top of honey. */
function store(context: StepContext, type: number): Step {
  const { finder, body, net } = context;
  const cell = finder.cell(body, (candidate) => {
    const hasRoom = cellLevel(candidate) < MAX_LEVEL;
    if (cellType(candidate) === type && hasRoom) return 3;
    if (type === Cell.nectar && cellType(candidate) === Cell.honey && hasRoom) return 2.5;
    return cellType(candidate) === Cell.clean ? 1 : 0;
  });
  const foundType = cell < 0 ? type : cellType(net.comb[cell]!);
  return cellStep(context, 'steps.store', cell, foundType, 0, foundType === Cell.clean ? MAX_LEVEL : MAX_LEVEL - 1);
}

/** Without royal jelly the bee has to eat pollen first. */
function makeJelly(context: StepContext, needed: number): Step | null {
  if (context.self.jelly >= needed) return null;
  return cellStep(context, 'steps.needJelly', nearestCell(context, Cell.pollen, 1), Cell.pollen, 1);
}

// ---- in the hive ----

function clean(context: StepContext): Step {
  if (!context.isInside) return goHome(context);
  return cellStep(context, 'steps.cell', nearestCell(context, Cell.dirty), Cell.dirty);
}

function feedLarva(context: StepContext): Step {
  if (!context.isInside) return goHome(context);
  const jellyStep = makeJelly(context, 0.1);
  if (jellyStep) return jellyStep;
  // the younger the larva, the more urgent
  const larva = context.finder.cell(context.body, (cell) => {
    const level = cellLevel(cell);
    return cellType(cell) === Cell.larva && level <= MAX_LARVA_LEVEL ? 1 + (MAX_LARVA_LEVEL - level) * 0.4 : 0;
  });
  return cellStep(context, 'steps.larva', larva, Cell.larva, 0, MAX_LARVA_LEVEL);
}

function ripenHoney(context: StepContext): Step {
  if (!context.isInside) return goHome(context);
  const cell = nearestCell(context, Cell.nectar, MIN_RIPE_LEVEL);
  return cellStep(context, 'steps.cell', cell, Cell.nectar, MIN_RIPE_LEVEL);
}

const neighborCells: number[] = [];

function build(context: StepContext): Step {
  if (!context.isInside) return goHome(context);
  const { comb } = context.net;
  // only next to a finished cell; begun ones first
  const cell = context.finder.cell(context.body, (candidate, id) => {
    if (cellType(candidate) !== Cell.none) return 0;
    const hasNeighbor = neighbors(id, neighborCells).some((neighbor) => cellType(comb[neighbor]!) !== Cell.none);
    return hasNeighbor ? 1 + cellLevel(candidate) * 0.6 : 0;
  });
  return cellStep(context, 'steps.build', cell, Cell.none);
}

function feedQueen(context: StepContext): Step {
  if (!context.isInside) return goHome(context);
  const jellyStep = makeJelly(context, 0.05);
  if (jellyStep) return jellyStep;
  return beeStep(
    'steps.queen',
    context.finder.entity(context.body, ({ net }) => net.kind === Kind.queen),
  );
}

const isWalkingBee = ({ net }: Remote, place: Sample) =>
  net.kind === Kind.bee && !(net.flags & EntFlag.rival) && place.mode === Mode.walk;

function askForFood(context: StepContext): Step {
  if (!context.isInside) return goHome(context);
  const nurse = context.finder.entity(
    context.body,
    (remote, _id, place) => isWalkingBee(remote, place) && !!(remote.net.flags & EntFlag.bot),
  );
  return beeStep('steps.nurse', nurse);
}

function helpBee(context: StepContext, messageKey: MessageKey, onlyBots: boolean): Step {
  if (!context.isInside) return goHome(context);
  const { finder, body, duty } = context;
  const bee = finder.entity(
    body,
    (remote, id, place) =>
      isWalkingBee(remote, place) &&
      isDeepInside(place.z) &&
      !duty.seen?.includes(id) &&
      (!onlyBots || !!(remote.net.flags & EntFlag.bot)),
  );
  return beeStep(messageKey, bee);
}

function giveNectar(context: StepContext): Step {
  if (context.self.nectar >= 0.05) return helpBee(context, 'steps.give', true);
  return visitFlower(context, 'nectar');
}

/** To the middle of the comb on the bee's own side. When it is there already there is nothing to point at. */
function atCombCentre({ body, world }: StepContext, messageKey: MessageKey, height: number, radius: number): Step {
  const y = world.hiveY + height;
  const isThere = Math.hypot(body.y - world.hiveY - height, body.z - HIVE.z) <= radius;
  return { messageKey, target: isThere ? null : [body.x, y, HIVE.z], radius: 0 };
}

function dance(context: StepContext): Step {
  if (context.hasPatch) return context.isInside ? atCombCentre(context, 'steps.dance', 4, 9) : goHome(context);
  return visitFlower(context, 'nectar', 'steps.findFlower');
}

function followDance(context: StepContext): Step {
  if (!context.isInside) return goHome(context);
  const dancer = context.finder.entity(
    context.body,
    ({ net }, _id, place) => net.kind === Kind.bee && place.mode === Mode.dance,
  );
  return beeStep(dancer ? 'steps.followDance' : 'steps.waitDance', dancer);
}

function carryWaste(context: StepContext): Step {
  const { isInside, self } = context;
  if (self.flags & Flag.cargo)
    return isInside ? { ...leaveHive(context), messageKey: 'steps.carryWaste' } : goToSite(context, 'steps.dropWaste');
  if (!isInside) return goHome(context);
  return cellStep(context, 'steps.takeWaste', nearestCell(context, Cell.dirty), Cell.dirty);
}

function guardEntrance(context: StepContext): Step {
  const { isInside, body, world } = context;
  if (isInside && isDeepInside(body.z)) return leaveHive(context);
  return { messageKey: 'steps.guard', target: world.gate(4), radius: 14 };
}

// ---- in the meadow ----

function collectNectar(context: StepContext): Step {
  const { self, duty, isInside } = context;
  const enough = duty.step < NO_LESSON ? 0.22 : 0.9;
  if (self.nectar > enough || (isInside && self.nectar > 0.04))
    return isInside ? store(context, Cell.nectar) : goHome(context);
  return visitFlower(context, 'nectar');
}

function collectPollen(context: StepContext): Step {
  const { self, isInside } = context;
  if (self.pollen > 0.92 || (isInside && self.pollen > 0.05))
    return isInside ? store(context, Cell.pollen) : goHome(context);
  return visitFlower(context, 'pollen', 'steps.flowerPollen');
}

function collectWater(context: StepContext): Step {
  const { self, isInside } = context;
  if (self.water > 0.9 || (isInside && self.water > 0.08)) return isInside ? spreadWater(context) : goHome(context);
  return isInside ? leaveHive(context) : nearestWater(context);
}

function spreadWater(context: StepContext): Step {
  const cell = context.finder.cell(context.body, (candidate) => {
    const type = cellType(candidate);
    return type === Cell.larva || type === Cell.brood ? 1 : 0;
  });
  return cellStep(context, 'steps.spreadWater', cell, Cell.brood);
}

/** The bird bath, or the nearest point at the edge of the pond. */
function nearestWater({ body, world }: StepContext): Step {
  const [bathX, bathY, bathZ, bathRadius] = world.birdbath;
  const toPond = Math.hypot(body.x - POND.x, body.z - POND.z) - POND.r;
  const toBath = Math.hypot(body.x - bathX, body.z - bathZ);
  if (toBath < toPond)
    return { messageKey: 'steps.water', target: [bathX, bathY + 1, bathZ], radius: bathRadius + 5, tone: Tone.water };
  const angle = Math.atan2(body.z - POND.z, body.x - POND.x);
  const edge = POND.r * 0.92;
  return {
    messageKey: 'steps.water',
    target: [POND.x + Math.cos(angle) * edge, POND.level + 1, POND.z + Math.sin(angle) * edge],
    radius: 26,
    tone: Tone.water,
  };
}

function collectResin(context: StepContext): Step {
  const { self, isInside, finder, body, world } = context;
  if (isInside) return leaveHive(context);
  if (self.resin > 0.9) return { messageKey: 'steps.seal', target: world.gate(6), radius: 13 };
  return { messageKey: 'steps.resin', target: finder.resin(body), radius: 9 };
}

function workInZone(context: StepContext): Step {
  const { isInside, world, body, duty, visited } = context;
  if (isInside) return leaveHive(context);
  if (world.zone(body.x, body.z) !== duty.zone) return goToSite(context, 'steps.visit');
  return flowerStep(
    context,
    'any',
    'steps.flower',
    (id) => world.flowers[id]!.zone !== duty.zone || visited.includes(id),
  );
}

/** Out to a zone, a flower there, and back. The count of the task says how far the bee has come. */
function makeTrip(context: StepContext): Step | null {
  const { isInside, world, body, duty } = context;
  if (duty.n >= 2) return isInside ? null : goHome(context);
  if (isInside) return leaveHive(context);
  if (world.zone(body.x, body.z) !== duty.zone || duty.n < 1) return goToSite(context, 'steps.visit');
  return flowerStep(context, 'any', 'steps.flower', (id) => world.flowers[id]!.zone !== duty.zone);
}

// ---- hunting and fighting ----

/** The hornet looks for bees outside the hive that it can hunt. */
const huntBees = (messageKey: MessageKey) => (context: StepContext) => {
  const { finder, body, world, isInside } = context;
  const bee = finder.entity(
    body,
    ({ net }, _id, place) =>
      net.kind === Kind.bee &&
      !(net.flags & EntFlag.spared) &&
      place.mode !== Mode.cell &&
      place.mode !== Mode.held &&
      world.inHive(place.x, place.y, place.z) < 0.5 &&
      Math.hypot(place.x - body.x, place.z - body.z) < PREY_RANGE,
  );
  if (bee) return { ...beeStep(messageKey, bee), tone: Tone.urgent };
  return isInside ? leaveNest(context) : { ...goHome(context), target: world.gate(24), radius: 30 };
};

const huntAnimal = (context: StepContext): Step => {
  const { duty, finder, body, net, isInside } = context;
  // moths are the only animals that are hunted in the hive
  if (duty.k === 'moth' && !isInside) return goHome(context);
  if (duty.k !== 'moth' && isInside) return leaveHome(context);
  const quarry = QUARRY[duty.k]!;
  const animal = finder.entity(body, (remote) => quarry.includes(KIND_OF[remote.net.kind]!));
  if (!animal) return { ...goToSite(context, 'steps.seek', Tone.urgent), foe: quarry[0]! };
  const kind = KIND_OF[net.remotes.get(animal.id)!.net.kind];
  const say = duty.k === 'dodge' ? 'steps.dodge' : 'steps.hunt';
  return { ...beeStep(say, animal), tone: Tone.urgent, foe: kind || quarry[0]! };
};

/** To a bee that needs help. When it is out of sight, to the place where it was last. */
const helpFriend = (messageKey: MessageKey, radius: number) => (context: StepContext) => {
  const { duty, net } = context;
  const place = duty.who === undefined ? undefined : latestSample(net.remotes.get(duty.who));
  if (!place) return goToSite(context, messageKey, Tone.urgent);
  const point: Vec3 = [place.x, place.y + 0.6, place.z];
  return { messageKey, target: point, radius, targetId: duty.who, tone: Tone.urgent };
};

function robHoney(context: StepContext): Step {
  const { world, body, isInside } = context;
  if (world.inHive(body.x, body.y, body.z) > 0.5) {
    const cell = nearestCell(context, Cell.honey, MIN_LOOT_LEVEL);
    return cellStep(context, 'steps.loot', cell, Cell.honey, MIN_LOOT_LEVEL);
  }
  return isInside ? leaveNest(context) : goHome(context);
}

const goToNest = ({ finder }: StepContext): Step => ({
  messageKey: 'steps.goToNest',
  target: finder.nest(),
  radius: 24,
});

/** By the name of the task. */
const PLANS: Record<string, (context: StepContext) => Step | null> = {
  clean,
  feed: feedLarva,
  honey: ripenHoney,
  build,
  queen: feedQueen,
  ask: askForFood,
  groom: (context) => helpBee(context, 'steps.groom', false),
  give: giveNectar,
  exit: leaveHome,
  orient: atSite('steps.ring'),
  patrol: atSite('steps.ring'),
  visit: (context) => (context.isInside ? leaveHome(context) : goToSite(context, 'steps.visit')),
  sip: (context) => visitFlower(context, 'nectar'),
  nectar: collectNectar,
  pollen: collectPollen,
  flowers: (context) => visitFlower(context, 'any', 'steps.flower', (id) => context.visited.includes(id)),
  taste: (context) =>
    visitFlower(context, 'any', 'steps.tasteNew', (_id, species) => !!context.duty.seen?.includes(species)),
  water: collectWater,
  resin: collectResin,
  guard: guardEntrance,
  dance,
  follow: followDance,
  prey: huntBees('steps.prey'),
  bite: huntBees('steps.bite'),
  nestfood: (context) =>
    context.isInside ? { messageKey: 'steps.feedNest', target: context.finder.nest(), radius: 0 } : goToNest(context),
  sap: (context) => (context.isInside ? { messageKey: 'steps.secretion', target: null, radius: 0 } : goToNest(context)),
  trash: carryWaste,
  crab: huntAnimal,
  mantis: huntAnimal,
  lizard: huntAnimal,
  dragonfly: huntAnimal,
  ant: huntAnimal,
  moth: huntAnimal,
  grub: huntAnimal,
  dodge: huntAnimal,
  field: workInZone,
  trip: makeTrip,
  race: atSite('steps.race'),
  dew: atSite('steps.honeydew'),
  loot: robHoney,
  warm: (context) => (context.isInside ? atCombCentre(context, 'steps.warm', 8, 7) : goHome(context)),
  rescue: helpFriend('steps.rescue', 9),
  defend: helpFriend('steps.defend', 0),
};
