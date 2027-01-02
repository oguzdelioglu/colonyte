// Duties: lessons in the first minutes, then short and varied work that suits the age and what the colony needs.
//
// - A duty that cannot be done right now is not given. One whose conditions are gone is replaced.
// - Lessons do not hold the player up: whoever does a later one unasked continues there. One that cannot be done waits.
// - The last duties are not repeated right away.
// - A wounded bee nearby or a hornet attacking the hive interrupts with an urgent duty.
// - The members of a party can share their work, see duty/team.ts.
export { firstDuty, force, nextDuty, send } from './duty/assign.ts';
export { riskOf } from './duty/catalog.ts';
export { STREAK, skip } from './duty/completion.ts';
export { possible } from './duty/conditions.ts';
export { adopt, HORNET_STEP, hasFinishedLessons, PLAIN } from './duty/lessons.ts';
export { OFFER_S, offer, take } from './duty/offers.ts';
export { progress, RACE_S, reach, unique } from './duty/progress.ts';
export { review } from './duty/review.ts';
export type { At, Duty } from './duty/types.ts';
export { call } from './duty/urgent.ts';
