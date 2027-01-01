// The families: who belongs to them and what they have earned. A name that players have reported can be changed here, or
// left as it is, and a family can be dissolved.
import type { AdminCommand, AdminFamily } from '../../../shared/admin.ts';
import { FAMILY_NAME_LENGTH } from '../../../shared/family.ts';
import { amount, longDate } from '../i18n/index.ts';
import { createElement, icon, setText, setVisible } from '../ui/dom.ts';
import { createSeal } from '../ui/family/seal.ts';
import { createCard, createSureButton } from './card.ts';
import { text } from './texts.ts';

export interface FamilyActions {
  onOpen: (key: string) => void;
  onSend: (command: AdminCommand) => void;
}

class Row {
  readonly root: HTMLElement;
  private family: AdminFamily;
  private shown = '';
  private readonly actions: FamilyActions;
  private readonly seal = createElement('span');
  private readonly name = createElement('b');
  private readonly about = createElement('small');
  private readonly reports = createElement('span', 'reports');
  private readonly week = createElement('span');
  private readonly all = createElement('small');
  private readonly members = createElement('div', 'kin');
  private readonly accept: HTMLButtonElement;
  private readonly input = createElement('input', '', {
    type: 'text',
    maxlength: FAMILY_NAME_LENGTH,
    required: true,
    'aria-label': text('families.name'),
  });
  private readonly form: HTMLFormElement;

  constructor(family: AdminFamily, actions: FamilyActions) {
    this.family = family;
    this.actions = actions;
    const button = (label: string, act: () => void) =>
      createElement('button', 'small', { type: 'button', onclick: act }, label);
    this.accept = button(text('families.accept'), () => this.rename(this.family.name));
    this.form = createElement(
      'form',
      '',
      { hidden: true },
      this.input,
      createElement('button', '', { type: 'submit' }, text('families.save')),
      createElement('button', 'quiet', { type: 'button', onclick: () => this.showForm(false) }, text('ban.cancel')),
    );
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.rename(this.input.value);
      this.showForm(false);
    });
    this.root = createElement(
      'li',
      '',
      {},
      this.seal,
      createElement('div', '', {}, this.name, this.about, this.reports),
      createElement('div', '', {}, this.week, this.all),
      this.members,
      createElement(
        'div',
        'c-actions',
        {},
        this.accept,
        button(text('families.rename'), () => this.showForm(!!this.form.hidden)),
        createSureButton(text('families.dissolve'), text('families.dissolveSure'), () =>
          actions.onSend({ t: 'dissolve', id: this.family.id }),
        ),
      ),
      this.form,
    );
    this.update(family);
  }

  private rename(name: string) {
    this.actions.onSend({ t: 'rename', id: this.family.id, name });
  }

  private showForm(isOpen: boolean) {
    setVisible(this.form, isOpen);
    if (!isOpen) return;
    this.input.value = this.family.name;
    this.input.select();
  }

  update(family: AdminFamily) {
    this.family = family;
    const now = JSON.stringify(family);
    if (now === this.shown) return;
    this.shown = now;
    const { name, level, members, reports, isHidden, weekPoints, points, founded } = family;
    this.seal.replaceChildren(createSeal(family, level));
    setText(this.name, name);
    const size = text('families.members', { n: members.length });
    setText(this.about, [text('families.level', { n: level }), size, longDate(new Date(founded))].join(' · '));
    const count = text('chat.reports', { n: reports });
    this.reports.replaceChildren(icon('flag'), isHidden ? `${count} · ${text('families.hidden')}` : count);
    setVisible(this.reports, reports > 0);
    setVisible(this.accept, reports > 0);
    setText(this.week, text('families.week', { n: weekPoints }));
    setText(this.all, text('families.all', { points: amount(points) }));
    this.members.replaceChildren(
      ...members.map((member) =>
        createElement(
          'button',
          `link status${member.here ? ' on' : ''}`,
          { type: 'button', onclick: () => this.actions.onOpen(member.key) },
          member.name || text('bans.nobody'),
        ),
      ),
    );
  }
}

export class FamilyList {
  readonly root: HTMLElement;
  private readonly actions: FamilyActions;
  private readonly rows = new Map<number, Row>();
  private readonly list = createElement('ul', 'families scroll');
  private readonly note = createElement('p', 'note', {});
  private readonly empty = createElement('p', 'empty', {}, text('families.empty'));

  constructor(actions: FamilyActions) {
    this.actions = actions;
    this.root = createCard('c-families', text('families.title'), this.note, this.list, this.empty);
  }

  /** In the order of the server: those with reports first. */
  update(families: AdminFamily[], count: number) {
    setText(this.note, text('families.note', { n: count }));
    setVisible(this.note, count > 0);
    setVisible(this.empty, !families.length);
    const present = new Set(families.map(({ id }) => id));
    for (const [id, row] of this.rows) {
      if (present.has(id)) continue;
      row.root.remove();
      this.rows.delete(id);
    }
    families.forEach((family, index) => {
      let row = this.rows.get(family.id);
      if (!row) {
        row = new Row(family, this.actions);
        this.rows.set(family.id, row);
      }
      row.update(family);
      // a row that stays in its place keeps the focus of its field
      if (this.list.children[index] !== row.root) this.list.insertBefore(row.root, this.list.children[index] ?? null);
    });
  }
}
