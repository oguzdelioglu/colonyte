// How many bots there are, and with how many names.
import { BOT_LIMITS, type BotSettings } from '../../../shared/bots.ts';
import { createElement, setText } from '../ui/dom.ts';
import { createCard } from './card.ts';
import { text } from './texts.ts';

const NAMES = ['bees', 'hornets', 'named'] as const;

export class BotForm {
  readonly root: HTMLElement;
  private readonly inputs: Record<keyof BotSettings, HTMLInputElement>;
  private readonly values: Record<keyof BotSettings, HTMLElement>;
  private readonly save: HTMLButtonElement;
  /** The admin has moved something that is not saved yet. */
  private isChanged = false;

  constructor(onSave: (settings: BotSettings) => void) {
    const slider = (name: keyof BotSettings) => {
      const [min, max] = BOT_LIMITS[name];
      return createElement('input', '', { type: 'range', min, max, name, oninput: () => this.change() });
    };
    this.inputs = { bees: slider('bees'), hornets: slider('hornets'), named: slider('named') };
    this.values = { bees: createElement('b'), hornets: createElement('b'), named: createElement('b') };
    this.save = createElement('button', '', { type: 'submit', disabled: true }, text('bots.save'));
    const form = createElement(
      'form',
      '',
      {},
      ...NAMES.map((name) =>
        createElement(
          'label',
          'field',
          {},
          createElement('span', 'row', {}, text(`bots.${name}`), this.values[name]),
          this.inputs[name],
        ),
      ),
      this.save,
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.isChanged = false;
      this.save.disabled = true;
      onSave({
        bees: this.inputs.bees.valueAsNumber,
        hornets: this.inputs.hornets.valueAsNumber,
        named: this.inputs.named.valueAsNumber,
      });
    });
    this.root = createCard('c-bots', text('bots.title'), createElement('p', 'note', {}, text('bots.note')), form);
  }

  private change() {
    this.isChanged = true;
    this.save.disabled = false;
    this.showValues();
  }
  private showValues() {
    for (const name of NAMES) setText(this.values[name], this.inputs[name].value);
  }

  update(settings: BotSettings) {
    if (this.isChanged) return;
    for (const name of NAMES) this.inputs[name].value = String(settings[name]);
    this.showValues();
  }
}
