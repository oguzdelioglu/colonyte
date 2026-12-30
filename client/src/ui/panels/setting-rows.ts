// The rows of the settings window: slider, switch and a choice of a few values.
import { type MessageKey, t } from '../../i18n/index.ts';
import { h, text } from '../dom.ts';
import { BASE, change, RANGE, type Settings, settings } from '../store.ts';

type KeysOfType<Value> = {
  [Key in keyof Settings]: Settings[Key] extends Value ? Key : never;
}[keyof Settings];
export type NumberSetting = KeysOfType<number>;
export type BooleanSetting = KeysOfType<boolean>;

/** A slider with its zero in the middle snaps to it within this distance. */
const ZERO_SNAP = 0.05;

export const settingLabel = (name: MessageKey, note?: MessageKey) =>
  h('span', '', {}, t(name), note ? h('small', '', {}, t(note)) : null);

export const subheading = (key: MessageKey) => h('h3', '', {}, t(key));

interface Slider {
  setting: NumberSetting;
  format: (value: number) => string;
  note?: MessageKey;
  onChange: () => void;
}

/** A double click restores the default. */
export function sliderRow(name: MessageKey, { setting, format, note, onChange }: Slider): HTMLElement {
  const [min, max] = RANGE[setting]!;
  const hasZeroInMiddle = min < 0;
  const output = h('output', '', {}, format(settings[setting]));
  const show = (value: number) => {
    input.style.setProperty('--v', `${((value - min) / (max - min)) * 100}%`);
    text(output, format(value));
  };
  const input: HTMLInputElement = h('input', hasZeroInMiddle ? 'mid' : '', {
    type: 'range',
    min,
    max,
    step: 0.01,
    value: settings[setting],
    'aria-label': t(name),
    oninput: () => {
      let value = Number(input.value);
      if (hasZeroInMiddle && Math.abs(value) < ZERO_SNAP) value = 0;
      show(value);
      change({ [setting]: value });
      onChange();
    },
    ondblclick: () => {
      input.value = String(BASE[setting]);
      input.dispatchEvent(new Event('input'));
    },
  });
  show(settings[setting]);
  return h('div', 'set sl', {}, settingLabel(name, note), output, input);
}

interface Switch {
  isOn: () => boolean;
  set: (on: boolean) => void;
  note?: MessageKey;
}

export function switchRow(name: MessageKey, { isOn, set, note }: Switch): HTMLElement {
  const button: HTMLButtonElement = h('button', 'sw', {
    type: 'button',
    role: 'switch',
    'aria-checked': String(isOn()),
    'aria-label': t(name),
    onclick: () => {
      const next = !isOn();
      button.setAttribute('aria-checked', String(next));
      set(next);
    },
  });
  return h('div', 'set', {}, settingLabel(name, note), button);
}

/** A switch for a setting that is on or off. */
export const toggleRow = (name: MessageKey, setting: BooleanSetting, note?: MessageKey) =>
  switchRow(name, { isOn: () => settings[setting], set: (on) => change({ [setting]: on }), note });

/** A row of buttons of which one is selected. */
export function choiceRow<Value extends string | number>(
  name: MessageKey,
  selected: Value,
  options: [value: Value, label: string][],
  onSelect: (value: Value) => void,
): HTMLElement {
  const buttons = options.map(([value, label]) => {
    const select = () => {
      buttons.forEach((button, index) => {
        button.setAttribute('aria-checked', String(options[index]![0] === value));
      });
      onSelect(value);
    };
    const attributes = { type: 'button', role: 'radio', 'aria-checked': String(value === selected), onclick: select };
    return h('button', '', attributes, label);
  });
  return h(
    'div',
    `set${options.length > 2 ? ' wide' : ''}`,
    {},
    settingLabel(name),
    h('div', 'seg', { role: 'radiogroup', 'aria-label': t(name) }, ...buttons),
  );
}
