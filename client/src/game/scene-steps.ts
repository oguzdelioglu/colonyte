// The next step of the livelier tasks: what to do right now, and where. The server decides which part comes next, see
// server/scenes/.
import { Cell, STILL_HUNGRY } from '../../../shared/comb.ts';
import { type SCENE_PARTS, SCENE_TASKS, type SceneTask, SMELLS } from '../../../shared/scenes.ts';
import type { MessageKey } from '../i18n/index.ts';
import { faceAt } from './comb-way.ts';
import { atHome, byPart, goToBee, goToBeeAtHome, goToFoe, type Plan, stay } from './mate-steps.ts';
import { atCombCentre, atSite, cellStep, goToSite, leaveHive, nearestCell, store } from './step-parts.ts';

/** Only the smell leads there. What is so near that it can be seen has a mark. */
const followSmell =
  (task: keyof typeof SMELLS, messageKey: MessageKey, arrive: Plan): Plan =>
  (context) => {
    const { duty, body } = context;
    if (!duty.at) return null;
    const [x, y, z] = duty.at;
    const { range, near } = SMELLS[task];
    if (Math.hypot(x - body.x, y - body.y, z - body.z) < near) return arrive(context);
    return { messageKey, target: null, radius: 0, smell: { source: [x, y, z], range } };
  };

/** The cell at the place that the server has given. */
const goToCell =
  (messageKey: MessageKey): Plan =>
  ({ duty, world, finder }) => {
    if (!duty.at) return null;
    const [x, y, z] = duty.at;
    const face = faceAt([x, y, z], world.hiveY);
    const cell = face ? world.nearestCell(face.comb, face.facing, y, z) : -1;
    return { messageKey, target: finder.cellPoint(cell), radius: 0, cell };
  };

const PARTS: { [Task in SceneTask]: Record<(typeof SCENE_PARTS)[Task][number], Plan> } = {
  breeze: {
    stand: atSite('steps.duetMeet'),
    beat: stay('steps.breezeBeat'),
  },
  hungry: {
    brood: atHome((context) =>
      cellStep(context, 'steps.hungryBrood', nearestCell(context, Cell.larva), Cell.larva, 0, STILL_HUNGRY),
    ),
    seek: atHome(followSmell('hungry', 'steps.hungrySeek', goToCell('steps.hungryFound'))),
  },
  shift: {
    stand: atHome((context) => goToSite(context, 'steps.shiftStand')),
    wait: stay('steps.shiftWait'),
    take: goToBeeAtHome('steps.shiftTake'),
    store: atHome((context) => store(context, Cell.nectar)),
  },
  inspect: {
    stand: atSite('steps.duetMeet'),
    wait: stay('steps.inspectWait'),
    check: goToBee('steps.inspectCheck'),
    drive: goToFoe('steps.inspectDrive'),
  },
  beetle: {
    comb: atHome((context) => atCombCentre(context, 'steps.beetleComb', 10, 20)),
    chase: goToBeeAtHome('steps.beetleChase'),
    carry: (context) =>
      context.isInside
        ? { ...leaveHive(context), messageKey: 'steps.beetleCarry' }
        : goToSite(context, 'steps.beetleDrop'),
    watch: stay('steps.beetleWatch'),
  },
};

/** By the name of the task, like all others. */
export const SCENE_PLANS = Object.fromEntries(SCENE_TASKS.map((task) => [task, byPart(PARTS[task])])) as Record<
  SceneTask,
  Plan
>;
