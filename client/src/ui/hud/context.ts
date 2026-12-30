import type { GameClient } from '../../game/game.ts';
import type { Session } from '../../game/session.ts';
import type { AnnouncementStage } from '../fest.ts';
import type { Toasts } from './toasts.ts';

/** What the parts of the HUD share. */
export interface HudContext {
  readonly game: GameClient;
  readonly session: Session;
  /** Element of the whole HUD. Its classes tell the style sheet what is going on. */
  readonly root: HTMLElement;
  readonly toasts: Toasts;
  /** Stage for the large announcements. */
  readonly fest: AnnouncementStage;
  /** Seconds of play since the page was opened. */
  time: number;
  /** Whether the player sees the HUD. */
  isShown: boolean;
  /** Asks for a sound and a vibration. */
  readonly cue: (name: string, value?: number) => void;
}
