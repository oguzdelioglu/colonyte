// The gardener sprays poison now and then: warns before it begins and while the player is in the garden.
import type { SelfState } from '../../../../shared/protocol.ts';
import { GARDEN } from '../../../../shared/world.ts';
import { t } from '../../i18n/index.ts';
import type { HudContext } from './context.ts';

/** Size of the cloud around the middle of the garden. */
const CLOUD_RADIUS = 270;
const CLOUD_HEIGHT = 130;
const REPEAT_SECONDS = 5;

export class SprayWarning {
  private readonly context: HudContext;
  /** Time of the HUD at which the poison is in the air, or 0 without any. */
  private startsAt = 0;
  private nextWarningAt = 0;

  constructor(context: HudContext) {
    this.context = context;
  }

  /** State of the garden when the player joins. */
  setActive(isActive: boolean) {
    this.startsAt = isActive ? this.context.time : 0;
  }

  /** The gardener announces to spray in some seconds, or begins at once. */
  announce(seconds: number | undefined) {
    this.startsAt = this.context.time + (seconds ?? 0);
    const message =
      seconds !== undefined && seconds > 0 ? t('notices.sprayWarning', { seconds }) : t('notices.sprayStarted');
    this.context.toasts.show(message, 'alarm', { tone: 'bad', seconds: 8, key: 'spray' });
    this.context.cue('warn');
  }

  end() {
    if (this.startsAt) this.context.toasts.show(t('notices.sprayEnded'), 'check', { seconds: 5 });
    this.startsAt = 0;
  }

  update(self: SelfState) {
    const { time } = this.context;
    if (!this.startsAt || time <= this.startsAt || time <= this.nextWarningAt || self.hp <= 0) return;
    const isInCloud = Math.hypot(self.x - GARDEN.x, self.z - GARDEN.z) < CLOUD_RADIUS && self.y < CLOUD_HEIGHT;
    if (!isInCloud) return;
    this.nextWarningAt = time + REPEAT_SECONDS;
    this.context.toasts.show(t('notices.sprayInside'), 'alarm', { tone: 'bad', seconds: 4.5, key: 'spray' });
    this.context.cue('warn');
  }
}
