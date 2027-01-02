// The next step of every task: what to do, and where.

import { Act, Mode } from '../../../shared/actions.ts';
import { Cell, cellLevel, cellType, neighbors } from '../../../shared/comb.ts';
import { Kind } from '../../../shared/constants.ts';
import { EntFlag, Flag } from '../../../shared/protocol.ts';
import { HIVE, POND } from '../../../shared/world.ts';
import { type MessageKey, NO_LESSON } from '../i18n/index.ts';
import type { Remote, Sample } from '../net/net.ts';
import { escort, visitPlace } from './escort-steps.ts';
import { latestSample, type SkipFlower, type Vec3 } from './guide-finder.ts';
import { JOINT_PLANS } from './joint-steps.ts';
import { SCENE_PLANS } from './scene-steps.ts';
import {
  atCombCentre,
  atSite,
  beeStep,
  cellStep,
  danceStep,
  flowerStep,
  goHome,
  goToNest,
  goToSite,
  leaveHive,
  leaveHome,
  leaveNest,
  MAX_LEVEL,
  nearestCell,
  type Step,
  type StepContext,
  store,
  Tone,
  visitFlower,
} from './step-parts.ts';
import { KIND_OF, QUARRY } from './threat.ts';

/** In the hive a load above this is stored before the next flight (share of a full one). */
const WORTH_UNLOADING = 0.3;
/** Cells with a larva up to this level can still be fed. */
const MAX_LARVA_LEVEL = 11;
/** Nectar from this level on can be turned into honey. */
const MIN_RIPE_LEVEL = 8;
/** Honey cells with less are not worth a robbery. */
const MIN_LOOT_LEVEL = 3;
/** Away from the entrance, where the guards stand. */
const isDeepInside = (z: number) => z < HIVE.z + 34;
/** A bee this near to the place of the task is the numb one (cm). */
const NUMB_RANGE = 4;
/** Bees further away from the entrance are no longer marked as prey. */
const PREY_RANGE = 170;

/** Finds the next step, or null when there is nothing to show. */
export function planStep(context: StepContext): Step | null {
  if (context.self.mode === Mode.cell) return { messageKey: 'steps.emerge', target: null, radius: 0 };
  const plan = Object.hasOwn(PLANS, context.duty.k) ? PLANS[context.duty.k] : undefined;
  return plan ? plan(context) : null;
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

/** The nectar comes from the flowers, or the honey from the stores. */
function giveNectar(context: StepContext): Step {
  if (context.self.nectar >= 0.05) return helpBee(context, 'steps.give', true);
  if (!context.isInside) return visitFlower(context, 'nectar');
  const honey = nearestCell(context, Cell.honey, 1);
  if (honey >= 0) return cellStep(context, 'steps.draw', honey, Cell.honey, 1);
  return cellStep(context, 'steps.draw', nearestCell(context, Cell.nectar, 1), Cell.nectar, 1);
}

function repairComb(context: StepContext): Step {
  if (!context.isInside) return goHome(context);
  return cellStep(context, 'steps.repair', nearestCell(context, Cell.worn), Cell.worn);
}

function raiseQueen(context: StepContext): Step {
  if (!context.isInside) return goHome(context);
  const jellyStep = makeJelly(context, 0.1);
  if (jellyStep) return jellyStep;
  return cellStep(context, 'steps.royal', nearestCell(context, Cell.queen), Cell.queen);
}

// ---- winter ----

function openHoney(context: StepContext): Step {
  if (!context.isInside) return goHome(context);
  return cellStep(context, 'steps.uncap', nearestCell(context, Cell.honey, MAX_LEVEL), Cell.honey, MAX_LEVEL);
}

function clearSnow(context: StepContext): Step {
  const { isInside, body, world } = context;
  if (isInside && isDeepInside(body.z)) return leaveHive(context);
  return { messageKey: 'steps.snow', target: world.gate(4), radius: 14 };
}

/** The server knows where the numb bee lies. As soon as it is in sight the way leads to the bee itself. */
function warmNumbBee(context: StepContext): Step {
  const { isInside, duty, finder, body } = context;
  if (!isInside) return goHome(context);
  const numb = finder.entity(body, ({ act }, _id, { x, y, z }) => {
    const [siteX, siteY, siteZ] = duty.at ?? [x, y, z];
    return act === Act.sleep && Math.hypot(x - siteX, y - siteY, z - siteZ) < NUMB_RANGE;
  });
  return numb ? beeStep('steps.thaw', numb) : goToSite(context, 'steps.thaw');
}

/** Out to the beam of light, and home again. */
function flyRound(context: StepContext): Step | null {
  const { isInside, duty } = context;
  if (duty.n >= 1) return isInside ? null : goHome(context);
  return isInside ? leaveHive(context) : goToSite(context, 'steps.airing');
}

function dance(context: StepContext): Step {
  if (context.hasPatch) return context.isInside ? danceStep(context, 'steps.dance', 'steps.dancing') : goHome(context);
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

/** At the flowers of these tasks a bee that can carry nothing more gets nothing more either: it has to unload first. */
function unloadFirst(context: StepContext): Step | null {
  const { self, isInside, finder } = context;
  if (self.kind === Kind.hornet) return null;
  if (!isInside) return finder.hasRoomForNectar || finder.hasRoomForPollen ? null : goHome(context);
  if (self.nectar > WORTH_UNLOADING) return store(context, Cell.nectar);
  return self.pollen > WORTH_UNLOADING ? store(context, Cell.pollen) : null;
}

/** From flower to flower. What the bee has visited already, or what else does not count, is left out. */
const visitFlowers = (messageKey: MessageKey, skip: (context: StepContext) => SkipFlower) => (context: StepContext) =>
  unloadFirst(context) ?? visitFlower(context, 'any', messageKey, skip(context));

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
  const unloading = unloadFirst(context);
  if (unloading) return unloading;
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
  const unloading = unloadFirst(context);
  if (unloading) return unloading;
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
  visit: visitPlace,
  escort,
  sip: (context) => visitFlower(context, 'nectar'),
  nectar: collectNectar,
  pollen: collectPollen,
  flowers: visitFlowers(
    'steps.flower',
    ({ visited }) =>
      (id) =>
        visited.includes(id),
  ),
  taste: visitFlowers(
    'steps.tasteNew',
    ({ duty }) =>
      (_id, species) =>
        !!duty.seen?.includes(species),
  ),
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
  repair: repairComb,
  royal: raiseQueen,
  warm: (context) => (context.isInside ? atCombCentre(context, 'steps.warm', 8, 7) : goHome(context)),
  uncap: openHoney,
  snow: clearSnow,
  thaw: warmNumbBee,
  airing: flyRound,
  rescue: helpFriend('steps.rescue', 9),
  defend: helpFriend('steps.defend', 0),
  ...SCENE_PLANS,
  ...JOINT_PLANS,
};
