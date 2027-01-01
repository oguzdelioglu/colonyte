// The corner of the screen: season, time, weather, the stores of the colony, and the own place in the honey league.
import { calendar, sunDir } from '../../../../shared/seasons.ts';
import type { Colony } from '../../game/session.ts';
import { kilograms, t } from '../../i18n/index.ts';
import { createElement, type IconName, icon, keycap, setMarkup } from '../dom.ts';
import { isChild } from '../people.ts';
import { SEASONS } from '../seasons.ts';
import type { HudContext } from './context.ts';

const WINTER = 3;
/** Height of the sun below which it is night. */
const NIGHT_SUN_HEIGHT = -0.07;

const twoDigits = (value: number) => String(value).padStart(2, '0');

export class ColonyInfo {
  /** The lines in the corner of the screen. */
  corner!: HTMLElement;
  /** Season and time, which phones show beside the age of the bee. */
  readonly clock = createElement('span', 'clock');
  private readonly context: HudContext;

  constructor(context: HudContext) {
    this.context = context;
  }

  build() {
    this.corner = createElement('div', 'colony sh');
  }

  update(colony: Colony | null) {
    if (!colony) return;
    const { net } = this.context.game;
    const now = calendar(net.epoch ? net.now() : Date.now() / 1000);
    const season = Math.floor(now.season);
    const hours = Math.floor(now.day * 24);
    // Shown in steps of ten minutes.
    const minutes = Math.floor((now.day * 24 - hours) * 6) * 10;
    const time = `${twoDigits(hours)}:${twoDigits(minutes)}`;
    const weather = this.weatherIcon(season, now.day);
    const stores = `${t('status.bees', { n: colony.pop })} · ${t('status.honeyKg', { n: kilograms(colony.honey) })}`;
    const hornets = colony.hornets
      ? createElement('small', 'hn', {}, t('status.hornets', { n: colony.hornets }))
      : null;
    this.corner.replaceChildren(
      createElement(
        'div',
        '',
        {},
        `${t(SEASONS[season]!)} · ${time}`,
        createElement('small', '', {}, stores),
        hornets,
        isChild() ? null : this.createRankLine(),
      ),
      icon(weather),
    );
    this.clock.replaceChildren(icon(weather), time);
  }

  /** The own place, and the key for the panel that tells more. */
  private createRankLine(): HTMLElement {
    const me = this.context.session.ranking?.week.me;
    const line = createElement('small', 'rk');
    const text = me?.place ? t('status.rank', { place: me.place, n: me.points }) : t('league.title');
    setMarkup(line, `${text} ${keycap('tab')}`);
    line.prepend(icon('queen'));
    return line;
  }

  private weatherIcon(season: number, day: number): IconName {
    const { weather } = this.context.game.scene;
    if (weather.snow > 0.3 || season === WINTER) return 'snow';
    if (weather.rain > 0.15) return 'rain';
    // Taken from the calendar, because the clock of the scene is one frame behind.
    return sunDir(day)[1]! < NIGHT_SUN_HEIGHT ? 'moon' : 'sun';
  }
}
