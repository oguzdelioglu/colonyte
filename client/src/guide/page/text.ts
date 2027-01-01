// Everything the guide says in one language: its own texts, the texts of the game, numbers and key caps.
import type { Risk } from '../../../../shared/rules.ts';
import { ZONE_KEYS } from '../../../../shared/world.ts';
import { type Action, DEFAULTS } from '../../game/keys.ts';
import { findMessage, formatMessage, formatPercent, formatShortNumber } from '../../i18n/format.ts';
import { RISK_KEYS } from '../../i18n/keys.ts';
import { LANGUAGES, type Language } from '../../i18n/languages.ts';
import type { Message, MessageKey, MessageValues } from '../../i18n/types.ts';
import { GUIDE_LANGUAGES } from '../languages.ts';
import type { GuideKey } from '../types.ts';
import { ACTION_ICON, keyCap, keyLabel, MOVE_KEYS, PAD_ONLY, padButton } from './key-caps.ts';

const NO_BREAK_SPACE = '\u00a0';

const isAction = (name: string): name is Action => name in DEFAULTS;

export function createText(language: Language) {
  const info = LANGUAGES[language];
  const game = info.messages;
  const guide = GUIDE_LANGUAGES[language];

  const format = (message: Message, values?: MessageValues) => formatMessage(info, message, values);
  const mouseButtons = [
    format(game.controls.leftClick),
    format(game.controls.middleClick),
    format(game.controls.rightClick),
  ];
  const keyName = (code: string) => keyLabel(code, mouseButtons);
  const key = (action: Action) => keyCap(action, keyName(DEFAULTS[action][0]!), ACTION_ICON[action]);

  function capOf(name: string): string {
    if (name === 'wasd') return keyCap(name, MOVE_KEYS, 'up');
    const button = PAD_ONLY[name];
    if (button) return padButton(name, button);
    return isAction(name) ? key(name) : '';
  }
  /** Turns key names such as {use} into key caps. A full stop or comma stays on the line of its cap. */
  const withKeys = (text: string) =>
    text.replace(/\{(\w+)\}([.,:;!?)]*)/g, (placeholder, name: string, mark: string) => {
      const cap = capOf(name);
      if (!cap) return placeholder;
      return mark ? `<span class="nb">${cap}${mark}</span>` : cap;
    });

  const number = (value: number, decimals = 0) => formatShortNumber(info, value, decimals);
  const zone = (index: number) => format(game.places[ZONE_KEYS[index]!]);
  return {
    language,
    game,
    guide,
    /** A text of the guide. */
    g: (name: GuideKey, values?: MessageValues) => withKeys(format(findMessage(guide, name), values)),
    /** A text of the game. */
    t: (name: MessageKey, values?: MessageValues) => withKeys(format(findMessage(game, name), values)),
    /** Any message, with key caps. */
    rich: (message: Message, values?: MessageValues) => withKeys(format(message, values)),
    key,
    keyName,
    zone,
    number,
    percent: (share: number) => formatPercent(info, share),
    seconds: (value: number, decimals = 1) =>
      `${number(value, decimals)}${NO_BREAK_SPACE}${format(guide.units.seconds)}`,
    minutes: (seconds: number) => `${number(seconds / 60)}${NO_BREAK_SPACE}${format(guide.units.minutes)}`,
    /** The coloured label for how dangerous a place or task is. */
    risk: (risk: Risk) => `<span class="risk r${risk}">${format(findMessage(game, RISK_KEYS[risk]))}</span>`,
  };
}
export type Text = ReturnType<typeof createText>;
