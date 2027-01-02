// What the steps of all tasks are built from: to the hive, to a flower, to a cell, to a bee.

import { Mode } from '../../../shared/actions.ts';
import { Cell, cellLevel, cellType } from '../../../shared/comb.ts';
import { Kind } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import type { SelfState } from '../../../shared/protocol.ts';
import { HIVE, type World } from '../../../shared/world.ts';
import type { MessageKey } from '../i18n/index.ts';
import type { Duty } from '../net/messages.ts';
import type { Net } from '../net/net.ts';
import type { Finder, Food, SkipFlower, Vec3 } from './guide-finder.ts';
import type { Mate } from './party.ts';
import type { ThreatKind } from './threat.ts';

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
  /** So far below that body is what the player has to reach (cm). */
  below?: number;
  /** Cells that glow: type, lowest and highest level, number of the best one. */
  wantedCells?: [number, number, number, number];
  flower?: number;
  /** The cell. Without `wantedCells` no other one will do. */
  cell?: number;
  /** Only the smell leads there: where it comes from, and from how far away it can be noticed (cm). */
  smell?: { source: Vec3; range: number };
  tone?: number;
  /** The target shines by itself: a beam of light would only hide it. */
  shines?: boolean;
  /** Animal to look for. */
  foe?: ThreatKind;
  /** The player it leads to: the id, and the name for the text. */
  mate?: number;
  name?: string;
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
  /** The other one of a task for two, whom the player accompanies, or for whom the party waits. */
  mate: Mate | undefined;
}

/** Levels of a full cell. */
export const MAX_LEVEL = 15;

// ---- building blocks ----

export const isHornet = ({ self }: StepContext) => self.kind === Kind.hornet;

export const leaveHive = ({ world }: StepContext): Step => ({
  messageKey: 'steps.leaveHive',
  target: world.gate(-8),
  radius: 0,
});
export const leaveNest = ({ finder }: StepContext): Step => ({
  messageKey: 'steps.leaveNest',
  target: finder.nest(),
  radius: 0,
});
export const leaveHome = (context: StepContext) => (isHornet(context) ? leaveNest(context) : leaveHive(context));
export const goHome = (context: StepContext): Step => ({
  messageKey: isHornet(context) ? 'steps.goToHive' : 'steps.goHome',
  target: context.world.gate(10),
  radius: 15,
});

export const goToNest = ({ finder }: StepContext): Step => ({
  messageKey: 'steps.goToNest',
  target: finder.nest(),
  radius: 24,
});

/** To the place that the server has given for the task. */
export const goToSite = ({ duty }: StepContext, messageKey: MessageKey, tone: number = Tone.honey): Step => ({
  messageKey,
  target: duty.at ? [duty.at[0], duty.at[1], duty.at[2]] : null,
  radius: duty.at?.[3] ?? 0,
  tone,
});

/** A task outside that takes place at its site. */
export const atSite = (messageKey: MessageKey) => (context: StepContext) =>
  context.isInside ? leaveHome(context) : goToSite(context, messageKey);

/** The same, where the place shines by itself. lift: so far above it is the mark, which must not cover it (cm). */
export const atLight =
  (messageKey: MessageKey, lift = 0) =>
  (context: StepContext): Step => {
    if (context.isInside) return leaveHome(context);
    const step = goToSite(context, messageKey);
    const [x, y, z] = step.target ?? context.world.gate(0);
    return { ...step, target: [x, y + lift, z], shines: true };
  };

/** The server rounds the places that it gives. */
const ROUNDING = 0.2;

/** The same, at the flower that stands there. */
export const atFlower =
  (messageKey: MessageKey) =>
  (context: StepContext): Step => {
    if (context.isInside) return leaveHome(context);
    const step = goToSite(context, messageKey);
    const [atX, , atZ] = step.target ?? context.world.gate(0);
    const flower = context.world.flowers.find(({ x, z }) => Math.hypot(x - atX, z - atZ) < ROUNDING);
    return { ...step, flower: flower?.id };
  };

export const cellStep = (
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
export const nearestCell = ({ finder, body }: StepContext, type: number, lowest = 0) =>
  finder.cell(body, (cell) => (cellType(cell) === type && cellLevel(cell) >= lowest ? 1 : 0));

export function flowerStep(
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

export const visitFlower = (context: StepContext, food: Food, messageKey?: MessageKey, skip?: SkipFlower) =>
  context.isInside ? leaveHive(context) : flowerStep(context, food, messageKey, skip);

export const beeStep = (messageKey: MessageKey, found: { id: number; point: Vec3 } | null): Step => ({
  messageKey,
  target: found?.point ?? null,
  radius: 0,
  targetId: found?.id,
});

/** To a cell with room for nectar or pollen. Nectar may also go on top of honey. */
export function store(context: StepContext, type: number): Step {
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

/** To the middle of the comb on the bee's own side. When it is there already there is nothing to point at. */
export function atCombCentre(
  { body, world }: StepContext,
  messageKey: MessageKey,
  height: number,
  radius: number,
): Step {
  const y = world.hiveY + height;
  const isThere = Math.hypot(body.y - world.hiveY - height, body.z - HIVE.z) <= radius;
  return { messageKey, target: isThere ? null : [body.x, y, HIVE.z], radius: 0 };
}

/** In the middle of the comb as well. During the dance nothing must be pressed any more: the same key would end it. */
export const danceStep = (context: StepContext, invitation: MessageKey, meanwhile: MessageKey): Step =>
  context.body.mode === Mode.dance
    ? { messageKey: meanwhile, target: null, radius: 0 }
    : atCombCentre(context, invitation, 4, 9);
