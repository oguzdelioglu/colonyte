// The next step of the livelier tasks: what to do right now, and where. The server decides which part comes next, see
// server/scenes/.
import { type SCENE_PARTS, SCENE_TASKS, type SceneTask } from '../../../shared/scenes.ts';
import { byPart, type Plan, stay } from './mate-steps.ts';
import { atSite } from './step-parts.ts';

const PARTS: { [Task in SceneTask]: Record<(typeof SCENE_PARTS)[Task][number], Plan> } = {
  breeze: {
    stand: atSite('steps.duetMeet'),
    beat: stay('steps.breezeBeat'),
  },
};

/** By the name of the task, like all others. */
export const SCENE_PLANS = Object.fromEntries(SCENE_TASKS.map((task) => [task, byPart(PARTS[task])])) as Record<
  SceneTask,
  Plan
>;
