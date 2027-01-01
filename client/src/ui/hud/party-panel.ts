// The party on the screen: every member with health, distance, an arrow and the step of the bond, or a question: come into
// my party, be my friend, do we do this task together?
// Phones show a small cell for each member. Touching the list opens the window of the party.
import { bondStep, TOGETHER } from '../../../../shared/bond.ts';
import { Kind } from '../../../../shared/constants.ts';
import type { JointTask } from '../../../../shared/joint.ts';
import { MateState } from '../../../../shared/party.ts';
import type { SelfState } from '../../../../shared/protocol.ts';
import { bearing } from '../../../../shared/seasons.ts';
import type { Question } from '../../game/friends.ts';
import type { Mate } from '../../game/party.ts';
import { distance, NO_LESSON, t, taskText } from '../../i18n/index.ts';
import { createPips } from '../bond.ts';
import { CELL, createElement, icon, keycap, rich, setText, setVisible } from '../dom.ts';
import type { HudContext } from './context.ts';
import { DUTY_ICON } from './symbols.ts';

/** Nearer than this no arrow is needed (cm). */
const ARROW_DISTANCE = 12;

interface Row {
  root: HTMLElement;
  arrow: HTMLElement;
  note: HTMLElement;
}

/** The first letter of a name, on the cell in the colour of the member. */
export function createBadge(name: string, color: string): HTMLElement {
  const badge = createElement('span', 'pb', { style: `--k:${color}` });
  badge.innerHTML = CELL;
  badge.append(createElement('b', '', {}, [...name][0]?.toLocaleUpperCase() ?? '?'));
  return badge;
}

/** How a member is doing, or the distance. */
export function mateNote(mate: Mate, range: number, kind: number): string {
  if (!mate.id) return t('party.absent');
  if (mate.state === MateState.dead) return t('party.dead');
  if (mate.state === MateState.down) return t('party.hurt');
  if (mate.state === MateState.inside && kind === Kind.bee) return t('party.inHive');
  return mate.isPlaced ? distance(range) : '';
}

export class PartyPanel {
  readonly root = createElement('div', 'party');
  private readonly context: HudContext;
  private readonly rows = new Map<number, Row>();
  private timeBar: HTMLElement | null = null;
  /** What is on the screen at the moment, to build it again only after a change. */
  private shown = '';

  constructor(context: HudContext, onOpen: () => void) {
    this.context = context;
    this.root.addEventListener('click', () => {
      if (!context.game.question) onOpen();
    });
    setVisible(this.root, false);
    // on a computer the chat stands above the party
    new ResizeObserver(() => {
      const height = this.root.offsetHeight;
      document.documentElement.style.setProperty('--party', height ? `${height + 8}px` : '0px');
    }).observe(this.root);
  }

  /** The language or the keys have changed. */
  rebuild() {
    this.shown = '';
  }

  update(self: SelfState) {
    const { question, party } = this.context.game;
    const { mates } = party;
    const content = question
      ? `?${question.about}|${question.by}|${question.task}|${question.isAnswered}|${question.isOtherReady}`
      : mates.map(({ n, id, name, bond }) => `${n}|${id}|${name}|${bondStep(bond?.points ?? 0)}`).join('\n');
    if (content !== this.shown) {
      this.shown = content;
      this.build(question);
    }
    if (question) this.timeBar?.style.setProperty('--v', (question.secondsLeft / question.seconds).toFixed(3));
    else for (const mate of mates) this.updateRow(mate, self);
  }

  private build(question: Question | null) {
    const { party } = this.context.game;
    const { mates } = party;
    const asking = question?.mate === undefined ? undefined : party.mateOf(question.mate);
    this.rows.clear();
    this.timeBar = null;
    this.root.classList.toggle('ask', !!question);
    this.root.classList.toggle('duo', question?.about === 'task');
    this.root.style.setProperty('--mate', asking?.color ?? 'var(--water)');
    setVisible(this.root, !!question || mates.length > 0);
    if (question) this.root.replaceChildren(...this.createQuestion(question));
    else if (mates.length) this.root.replaceChildren(this.createHead(), ...mates.map((mate) => this.createRow(mate)));
    else this.root.replaceChildren();
  }

  private createHead(): HTMLElement {
    const head = createElement('div', 'ph sh', {}, icon('friend'), t('party.title'));
    head.insertAdjacentHTML('beforeend', keycap('party'));
    return head;
  }

  private createRow({ n, name, color, bond }: Mate): HTMLElement {
    const arrow = createElement('i', 'ar');
    const note = createElement('small');
    const badge = createBadge(name, color);
    badge.append(arrow);
    const root = createElement(
      'div',
      'pm sh',
      { style: `--k:${color}` },
      badge,
      createElement('span', 'pn', {}, name),
      note,
      createElement('span', 'vitals', {}, createElement('i', 'bar'), createPips(bondStep(bond?.points ?? 0))),
    );
    this.rows.set(n, { root, arrow, note });
    return root;
  }

  private updateRow(mate: Mate, self: SelfState) {
    const row = this.rows.get(mate.n);
    if (!row) return;
    const dx = mate.x - self.x;
    const dz = mate.z - self.z;
    const range = Math.hypot(dx, mate.y - self.y, dz);
    const isHere = mate.id > 0 && mate.state !== MateState.dead;
    row.root.style.setProperty('--v', isHere ? (mate.hp / 100).toFixed(2) : '0');
    row.root.classList.toggle('off', !isHere);
    row.root.classList.toggle('hurt', isHere && mate.state === MateState.down);
    // the bond works while the two are beside each other
    row.root.classList.toggle('near', isHere && mate.isPlaced && range < TOGETHER);
    setText(row.note, mateNote(mate, range, self.kind));
    const hasArrow = isHere && mate.isPlaced && range > ARROW_DISTANCE;
    setVisible(row.arrow, hasArrow);
    // up is where the player looks
    const turn = bearing(dx, dz) + this.context.game.input.yaw;
    if (hasArrow) row.arrow.style.transform = `rotate(${turn.toFixed(2)}rad)`;
  }

  private createQuestion(question: Question): HTMLElement[] {
    const { game } = this.context;
    const { about, by, task, block } = question;
    const answer = (key: string, label: string, className: string, act: () => void) => {
      const onclick = (event: Event) => {
        // a touch of the list would open the window
        event.stopPropagation();
        act();
      };
      const button = createElement('button', className, { type: 'button', tabindex: -1, onclick });
      if (key) button.innerHTML = keycap(key);
      button.append(label);
      return button;
    };
    const yes = { party: 'party.accept', friend: 'party.yes', task: 'bond.agree' } as const;
    const no = task ? 'bond.later' : 'party.decline';
    const answers = createElement(
      'div',
      'pa',
      {},
      answer('accept', t(yes[about]), 'yes', () => game.question?.accept()),
      answer('decline', t(no), 'no', () => game.question?.decline()),
      block ? answer('', t('party.block'), 'never', () => game.question?.block?.()) : null,
    );
    this.timeBar = createElement('i', 'bar');
    if (task) {
      const parts = [createTask(task, question), this.timeBar];
      if (!question.isAnswered) parts.splice(1, 0, answers);
      return parts;
    }
    const text = t(about === 'party' ? 'party.invites' : 'party.wantsFriendship', { name: by });
    return [createElement('p', '', { role: 'status' }, icon('friend'), text), answers, this.timeBar];
  }
}

/** What is known of the answers to a task for two. */
function answerNote({ by, isAnswered, isOtherReady }: Question): string {
  if (isAnswered) return t('bond.waiting', { name: by });
  return isOtherReady ? t('bond.otherReady', { name: by }) : '';
}

/** The task for two that could begin. */
function createTask(task: JointTask, question: Question): HTMLElement {
  const { title, text } = taskText(task, NO_LESSON);
  const note = answerNote(question);
  const about = createElement('span', 'about');
  about.innerHTML = rich(text);
  return createElement(
    'div',
    'pq',
    { role: 'status' },
    icon(DUTY_ICON[task] ?? 'friend'),
    createElement('small', '', {}, t('bond.with', { name: question.by })),
    createElement('b', '', {}, title),
    about,
    note ? createElement('em', '', {}, note) : null,
  );
}
