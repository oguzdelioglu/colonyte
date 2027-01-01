// The rows of the settings window: slider, switch and a choice of a few values.
import { type MessageKey, t } from '../../i18n/index.ts';
import { createElement, setText } from '../dom.ts';
import { change, DEFAULT_SETTINGS, RANGE, type Settings, settings } from '../store.ts';

type KeysOfType<Value> = {
  [Key in keyof Settings]: Settings[Key] extends Value ? Key : never;
}[keyof Settings];
export type NumberSetting = KeysOfType<number>;
export type BooleanSetting = KeysOfType<boolean>;

/** A slider with its zero in the middle snaps to it within this distance. */
const ZERO_SNAP = 0.05;

export const settingLabel = (name: MessageKey, note?: MessageKey) =>
  createElement('span', '', {}, t(name), note ? createElement('small', '', {}, t(note)) : null);

export const subheading = (key: MessageKey) => createElement('h3', '', {}, t(key));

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
  const output = createElement('output', '', {}, format(settings[setting]));
  const show = (value: number) => {
    input.style.setProperty('--v', `${((value - min) / (max - min)) * 100}%`);
    setText(output, format(value));
  };
  const input: HTMLInputElement = createElement('input', hasZeroInMiddle ? 'mid' : '', {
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
      input.value = String(DEFAULT_SETTINGS[setting]);
      input.dispatchEvent(new Event('input'));
    },
  });
  show(settings[setting]);
  return createElement('div', 'set sl', {}, settingLabel(name, note), output, input);
}

interface Switch {
  isOn: () => boolean;
  set: (on: boolean) => void;
  note?: MessageKey;
}

export function switchRow(name: MessageKey, { isOn, set, note }: Switch): HTMLElement {
  const button: HTMLButtonElement = createElement('button', 'sw', {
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
  return createElement('div', 'set', {}, settingLabel(name, note), button);
}

/** A row with a button that leads to another window. */
export const wayRow = (name: MessageKey, note: MessageKey, label: MessageKey, action: () => void) =>
  createElement(
    'div',
    'set',
    {},
    settingLabel(name, note),
    createElement('button', 'btn', { type: 'button', onclick: () => action() }, t(label)),
  );

/** A switch for a setting that is on or off. */
export const toggleRow = (name: MessageKey, setting: BooleanSetting, note?: MessageKey) =>
  switchRow(name, { isOn: () => settings[setting], set: (on) => change({ [setting]: on }), note });

/** A value with its name, and a picture that stands in the place of the name. */
type Option<Value> = readonly [value: Value, label: string, picture?: Node];

/** A row of buttons of which one is selected. */
export function choiceRow<Value extends string | number>(
  name: MessageKey,
  selected: Value,
  options: readonly Option<Value>[],
  onSelect: (value: Value) => void,
): HTMLElement {
  const buttons = options.map(([value, label, picture]) => {
    const select = () => {
      buttons.forEach((button, index) => {
        button.setAttribute('aria-checked', String(options[index]![0] === value));
      });
      onSelect(value);
    };
    const attributes = {
      type: 'button',
      role: 'radio',
      'aria-checked': String(value === selected),
      'aria-label': picture && label,
      title: picture && label,
      onclick: select,
    };
    return createElement('button', '', attributes, picture ?? label);
  });
  return createElement(
    'div',
    `set${options.length > 2 ? ' wide' : ''}`,
    {},
    settingLabel(name),
    createElement('div', 'seg', { role: 'radiogroup', 'aria-label': t(name) }, ...buttons),
  );
}
