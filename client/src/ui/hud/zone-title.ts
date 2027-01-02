// Entering another area shows for a moment its name, its danger and the animals that live there.
import { Kind } from '../../../../shared/constants.ts';
import type { SelfState } from '../../../../shared/protocol.ts';
import { DWELLERS, GROUNDS } from '../../../../shared/wild.ts';
import { KIND_OF, type ThreatKind } from '../../game/threat.ts';
import { NO_LESSON, t, zoneName } from '../../i18n/index.ts';
import { RISK_KEYS } from '../../i18n/keys.ts';
import { createElement, setVisible, svg } from '../dom.ts';
import { FOE_LOOKS } from '../foes.ts';
import { pips } from '../risk.ts';
import type { HudContext } from './context.ts';

const NOWHERE = -1;
/** The open meadow comes after this zone and has no title. */
const LAST_TITLED_ZONE = 8;
/** The player must stay this long, so that flying along a border shows nothing. */
const SETTLE_SECONDS = 1.4;
const PAUSE_SECONDS = 12;
const VISIBLE_SECONDS = 3.6;
const FADE_MS = 400;
/** The first lessons are not disturbed by titles. */
const FIRST_LESSON_WITH_TITLES = 7;

export class ZoneTitle {
  readonly root = createElement('div', 'ground');
  private readonly context: HudContext;
  /** The zone the player is in, and for how long. */
  private current = NOWHERE;
  private stayedFor = 0;
  private lastTitled = NOWHERE;
  private titledAt = -99;
  /** How long the title still stays visible. */
  private secondsLeft = 0;

  constructor(context: HudContext) {
    this.context = context;
  }

  reset() {
    this.current = NOWHERE;
    this.stayedFor = 0;
    this.lastTitled = NOWHERE;
    this.titledAt = -99;
    this.secondsLeft = 0;
    setVisible(this.root, false);
  }

  update(self: SelfState, isInside: boolean, dt: number) {
    this.updateFade(dt);
    const zone = isInside || self.hp <= 0 ? NOWHERE : this.context.game.world.zone(self.x, self.z);
    if (zone !== this.current) {
      this.current = zone;
      this.stayedFor = 0;
      return;
    }
    this.stayedFor += dt;
    if (this.canShow(zone)) this.show(zone, self.kind === Kind.hornet);
  }

  private updateFade(dt: number) {
    if (this.secondsLeft <= 0) return;
    this.secondsLeft = this.context.fest.hold ? 0 : this.secondsLeft - dt;
    if (this.secondsLeft > 0) return;
    this.root.classList.add('bye');
    setTimeout(() => {
      if (this.secondsLeft <= 0) setVisible(this.root, false);
    }, FADE_MS);
  }

  private canShow(zone: number): boolean {
    const { fest, game, time, toasts } = this.context;
    const hasTitle = zone > NOWHERE && zone <= LAST_TITLED_ZONE && zone !== this.lastTitled;
    return (
      hasTitle &&
      this.stayedFor >= SETTLE_SECONDS &&
      !fest.hold &&
      !fest.busy &&
      toasts.isEmpty &&
      time - this.titledAt >= PAUSE_SECONDS &&
      !game.threats.hunter &&
      (game.guide.duty?.step ?? NO_LESSON) >= FIRST_LESSON_WITH_TITLES
    );
  }

  private show(zone: number, isHornet: boolean) {
    this.lastTitled = zone;
    this.titledAt = this.context.time;
    this.secondsLeft = VISIBLE_SECONDS;
    const { risk } = GROUNDS[zone]!;
    const enemies = [...new Set(DWELLERS[zone] ?? [])]
      .map((kind): ThreatKind | undefined => KIND_OF[kind])
      .filter((kind) => kind !== undefined && !(isHornet && kind === 'hornet'));
    const symbols = enemies.map((kind) => svg(FOE_LOOKS[kind!].icon)).join('');
    this.root.innerHTML = `<h3 class="sh"></h3><p class="sh">${pips(risk)}<span>${t(RISK_KEYS[risk])}</span>${symbols}</p>`;
    this.root.firstElementChild!.textContent = zoneName(zone);
    this.root.classList.remove('bye');
    setVisible(this.root, true);
  }
}
