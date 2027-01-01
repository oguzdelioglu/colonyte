// When there is time to tell something that is not urgent.
import { Mode } from '../../../../shared/actions.ts';
import type { SelfState } from '../../../../shared/protocol.ts';
import { lessonProgress, NO_LESSON } from '../../i18n/index.ts';
import type { HudContext } from './context.ts';

/** No enemy is near, nothing else is announced, and no window hides the display. */
export const isQuiet = ({ fest }: HudContext, { hp, mode }: SelfState): boolean =>
  !fest.hold &&
  !fest.busy &&
  hp > 0 &&
  mode !== Mode.dead &&
  mode !== Mode.cell &&
  !document.documentElement.classList.contains('docked');

/** The lessons need the attention of a new player. */
export const isInLesson = ({ game }: HudContext): boolean =>
  lessonProgress(game.guide.duty?.step ?? NO_LESSON) !== null;
