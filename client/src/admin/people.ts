// Everyone who is connected. Whoever plays with somebody else stands in a frame with them, see group-frame.ts; then come
// those who play alone, and at the end those who look at the start screen.
import type { AdminPerson } from '../../../shared/admin.ts';
import { createElement, setText, setVisible } from '../ui/dom.ts';
import { sourceName } from './brands.ts';
import { createCard } from './card.ts';
import { COMPANIES, type Company, type CompanyName, type Group } from './company.ts';
import { ANY_KIND, createSearch, Filter, KIND_OPTIONS } from './filter.ts';
import { type GroupContext, GroupFrame } from './group-frame.ts';
import { type PeopleActions, PersonRow } from './person-row.ts';
import { arrange, Keeper } from './rows.ts';
import { countryName, text } from './texts.ts';

const STATES = ['all', 'playing', 'menu'] as const;
type StateFilter = (typeof STATES)[number];
/** Whoever reads the life card is still in the game. */
const stateOf = ({ state }: AdminPerson): StateFilter => (state === 'menu' ? 'menu' : 'playing');

/** The filters. What is left out is as the buttons say. */
interface Choice {
  state?: StateFilter;
  kind?: number;
  company?: CompanyName;
}

export class People {
  readonly root: HTMLElement;
  private readonly actions: PeopleActions;
  private readonly rows = new Keeper<number, PersonRow>();
  private readonly frames = new Keeper<string, GroupFrame>();
  private readonly list = createElement('ul', 'people');
  private readonly empty = createElement('p', 'empty', {}, text('people.empty'));
  private readonly states = new Filter(
    text('filter.state'),
    STATES.map((state) => ({ value: state, label: text(`filter.${state}`) })),
    () => this.show(),
  );
  private readonly companies = new Filter(
    text('filter.company'),
    COMPANIES.map((company) => ({ value: company, label: text(`filter.${company}`) })),
    () => this.show(),
  );
  private readonly kinds = new Filter(text('filter.kind'), KIND_OPTIONS(), () => this.show());
  private readonly search = createSearch(text('people.search'), () => this.show());
  private company: Company | null = null;
  private people: readonly AdminPerson[] = [];
  private now = 0;

  constructor(actions: PeopleActions) {
    this.actions = actions;
    const columns = (['player', 'where', 'condition', 'connection', 'since'] as const).map((name) =>
      createElement('span', '', {}, text(`people.${name}`)),
    );
    const head = createElement('div', 'person-head', { 'aria-hidden': 'true' }, ...columns, createElement('span'));
    const choices = [this.states.root, this.companies.root, this.kinds.root];
    const filters = createElement('div', 'filters', {}, ...choices, this.search);
    this.root = createCard('c-people', text('people.title'), filters, head, this.list, this.empty);
  }

  update(people: readonly AdminPerson[], company: Company, now: number) {
    this.people = people;
    this.company = company;
    this.now = now;
    this.show();
  }

  private isWanted(person: AdminPerson): boolean {
    const wanted = this.search.value.trim().toLowerCase();
    const { name, ip, country, device, source, referrer, campaign } = person;
    const words = [name, ip, countryName(country), device, sourceName(source), referrer, campaign];
    return !wanted || words.join('\n').toLowerCase().includes(wanted);
  }

  private show() {
    const { company, now } = this;
    if (!company) return;
    const found = this.people.filter((person) => this.isWanted(person));
    const choose = ({
      state = this.states.value,
      kind = this.kinds.value,
      company: name = this.companies.value,
    }: Choice) =>
      found.filter(
        (person) =>
          (state === 'all' || stateOf(person) === state) &&
          (kind === ANY_KIND || person.kind === kind) &&
          company.fits(person, name),
      );
    this.states.showCounts((state) => choose({ state }).length);
    this.kinds.showCounts((kind) => choose({ kind }).length);
    this.companies.showCounts((name) => choose({ company: name }).length);

    // whoever belongs to somebody who fits stays visible as well
    const shown = new Set(choose({}));
    const groups = company.groups.filter(({ screens }) => screens.flat().some((person) => shown.has(person)));
    const rowOf = (person: AdminPerson, card: readonly AdminPerson[]) => {
      const row = this.rows.get(person.id, () => new PersonRow(person, this.actions));
      row.update(person, company, now, card);
      return row;
    };
    arrange(
      this.list,
      groups.map((group) => this.elementOf(group, { company, now, rowOf })),
    );
    this.rows.tidy();
    this.frames.tidy();
    setText(this.empty, text(this.people.length ? 'people.noneFits' : 'people.empty'));
    setVisible(this.empty, !groups.length);
  }

  private elementOf(group: Group, context: GroupContext): HTMLElement {
    const [people] = group.screens;
    const isOne = !group.party && people!.length === 1;
    if (isOne) return context.rowOf(people![0]!, people!).root;
    const frame = this.frames.get(group.key, () => new GroupFrame(this.actions));
    frame.update(group, context);
    return frame.root;
  }
}
