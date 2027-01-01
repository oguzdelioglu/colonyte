// Name, emblem and colour of a family, for a new one and for a change. Every sample is the seal as it would be.
import { EMBLEMS, FAMILY_NAME_LENGTH, SEAL_COLORS, type Seal } from '../../../../../shared/family.ts';
import { type MessageKey, t } from '../../../i18n/index.ts';
import { createElement, icon } from '../../dom.ts';
import { emblemLook, SEAL_LOOKS } from '../../family/looks.ts';
import { createSmallSeal } from '../../family/seal.ts';
import { readyFamilyName } from '../../ready-names.ts';
import { renew } from '../sheet.ts';

/** What the fields say. */
export interface SealDraft extends Seal {
  name: string;
}

/** One of several seals that differ in a single thing. */
function createChoice(seal: Seal, name: MessageKey, key: string, isChosen: boolean, choose: () => void) {
  const label = t(name);
  const attributes = {
    type: 'button',
    role: 'radio',
    'aria-checked': String(isChosen),
    'aria-label': label,
    title: label,
    'data-key': key,
    onclick: choose,
  };
  return createElement('button', 'kin-choice', attributes, createSmallSeal(seal));
}

export class SealForm {
  readonly parts: HTMLElement[];
  private readonly draft: SealDraft;
  private readonly onChange: () => void;
  private readonly input = createElement('input', '', {
    maxlength: FAMILY_NAME_LENGTH,
    autocomplete: 'off',
    autocapitalize: 'words',
    spellcheck: 'false',
    enterkeyhint: 'done',
    id: 'family-name',
  });
  private readonly field: HTMLElement;
  private readonly emblems = createElement('div', 'kin-choices', { role: 'radiogroup' });
  private readonly colors = createElement('div', 'kin-choices fam-colors', { role: 'radiogroup' });

  /** The form writes into the draft, and says when it has done so. */
  constructor(draft: SealDraft, onChange: () => void) {
    this.draft = draft;
    this.onChange = onChange;
    this.input.value = draft.name;
    this.input.addEventListener('input', () => {
      draft.name = this.input.value;
      this.markBad(false);
      onChange();
    });
    this.field = createElement(
      'div',
      'field',
      {},
      createElement('label', '', { for: this.input.id }, t('family.name')),
      this.input,
      this.createDice(),
    );
    this.emblems.setAttribute('aria-label', t('family.emblem'));
    this.colors.setAttribute('aria-label', t('family.color'));
    this.parts = [
      this.field,
      createElement('h3', '', {}, t('family.emblem')),
      this.emblems,
      createElement('h3', '', {}, t('family.color')),
      this.colors,
    ];
    this.fill();
  }

  /** The name has not been accepted. */
  markBad(isBad: boolean) {
    this.field.classList.toggle('bad', isBad);
  }

  private createDice() {
    const label = t('family.otherName');
    const roll = () => {
      this.input.value = readyFamilyName(this.input.value);
      this.input.dispatchEvent(new Event('input'));
    };
    const attributes = { type: 'button', 'aria-label': label, title: label, onclick: roll };
    return createElement('button', 'dice', attributes, icon('dice'));
  }

  private fill() {
    const { draft } = this;
    const choose = (change: Partial<Seal>) => () => {
      Object.assign(draft, change);
      this.fill();
      this.onChange();
    };
    const { emblem: ownEmblem, color: ownColor } = draft;
    renew(
      this.emblems,
      EMBLEMS.map((_, emblem) => {
        const seal = { emblem, color: ownColor };
        return createChoice(seal, emblemLook(emblem).name, `e${emblem}`, emblem === ownEmblem, choose({ emblem }));
      }),
    );
    renew(
      this.colors,
      SEAL_LOOKS.slice(0, SEAL_COLORS).map(({ name }, color) =>
        createChoice({ emblem: ownEmblem, color }, name, `c${color}`, color === ownColor, choose({ color })),
      ),
    );
  }
}
