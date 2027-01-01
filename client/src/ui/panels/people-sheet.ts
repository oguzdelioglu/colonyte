// The window "Who is playing?": everybody who plays in this browser, and a place for somebody new, for a child and for a
// guest. Only on the start screen.
import { colorOf } from '../../game/party.ts';
import type { Session } from '../../game/session.ts';
import { t } from '../../i18n/index.ts';
import { forgetKey } from '../../net/account-keys.ts';
import { createElement, icon } from '../dom.ts';
import { createBadge } from '../hud/party-panel.ts';
import {
  allKeys,
  forgetPerson,
  hasRoomForPeople,
  isBeside,
  isChild,
  isUnknown,
  isVisitor,
  knownPeople,
  noteChild,
  onPerson,
  type Person,
  useGuest,
  useNewPerson,
} from '../people.ts';
import { NOBODY, personInUse, usePerson } from '../storage.ts';
import { createSum, type Sum } from './grown-ups.ts';
import { switchRow } from './setting-rows.ts';
import { backButton, closeSheet, heading, type OpenSheet, paragraph, rebuildSheet, sheet } from './sheet.ts';
import { tile } from './tiles.ts';

/** Somebody is only taken off the list by a second press within this time. */
const CONFIRM_MS = 6000;

let opened: OpenSheet | null = null;
const rebuild = () => {
  if (opened) rebuildSheet(opened);
};
// the server has answered: this is the profile of a child now, or not any more
onPerson(rebuild);

function noteOf({ id, isChild: isOfChild }: Person): string {
  if (isBeside(id)) return t('people.beside');
  const profile = isOfChild ? t('people.child') : '';
  return [id === personInUse() ? t('people.inUse') : '', profile].filter(Boolean).join(' · ');
}

const nameOf = ({ name }: Person) => name || t('people.newPlayer');

export function peopleSheet(session: Session) {
  /** Who waits for the second press. */
  let leaving: string | null = null;
  let timer = 0;
  /** Only a grown-up turns the profile of a child off. */
  let sum: Sum | null = null;
  let isWrong = false;

  const begin = () => {
    session.switchPerson();
    closeSheet();
  };
  const choose = (id: string) => {
    if (id === personInUse()) {
      closeSheet();
      return;
    }
    usePerson(id);
    begin();
  };

  const remove = (id: string) => {
    clearTimeout(timer);
    if (leaving !== id) {
      leaving = id;
      timer = window.setTimeout(() => {
        leaving = null;
        rebuild();
      }, CONFIRM_MS);
      rebuild();
      return;
    }
    leaving = null;
    const wasHere = id === personInUse();
    const key = forgetPerson(id);
    if (key) void forgetKey(key, allKeys());
    if (wasHere) {
      usePerson(NOBODY);
      session.switchPerson();
    } else rebuild();
  };

  const createPerson = (person: Person, index: number) => {
    const { id } = person;
    const name = nameOf(person);
    const isLeaving = leaving === id;
    const note = isLeaving ? t('people.removeSure') : noteOf(person);
    const label = t('people.remove', { name });
    const isHere = id === personInUse();
    return createElement(
      'li',
      isHere ? 'here' : '',
      {},
      createElement(
        'button',
        'who',
        {
          type: 'button',
          'data-key': `p${id}`,
          'data-pad': 'first',
          disabled: isBeside(id),
          onclick: () => choose(id),
        },
        createBadge(name, colorOf(index + 1)),
        createElement('span', '', {}, name, note ? createElement('small', '', {}, note) : null),
        isHere ? icon('check') : null,
      ),
      isBeside(id)
        ? null
        : createElement(
            'button',
            isLeaving ? 'btn' : 'px',
            { type: 'button', 'data-key': `x${id}`, 'aria-label': label, title: label, onclick: () => remove(id) },
            isLeaving ? t('people.removeNow') : icon('close'),
          ),
    );
  };

  const createNewcomers = () => {
    const isFull = !hasRoomForPeople();
    const add = (isNewChild: boolean) => () => {
      if (useNewPerson(isNewChild)) begin();
    };
    const visit = () => {
      useGuest();
      begin();
    };
    return createElement(
      'nav',
      'pz-tiles',
      { 'aria-label': t('people.who') },
      tile('wing', 'people.newPlayer', add(false), {
        note: 'people.newPlayerNote',
        isDisabled: isFull,
        isFirst: true,
      }),
      tile('star', 'people.newChild', add(true), { note: 'people.newChildNote', isDisabled: isFull }),
      tile('moon', 'people.guest', visit, { note: 'people.guestNote' }),
    );
  };

  const setChild = (isOne: boolean) => {
    // without an account the server learns of it with the first life
    if (session.token) session.manageAccount('child', isOne);
    else noteChild(isOne);
  };
  const ask = () => {
    sum = createSum();
    rebuild();
  };
  const answer = (value: number) => {
    isWrong = value !== sum?.result;
    sum = isWrong ? createSum() : null;
    if (!isWrong) setChild(false);
    rebuild();
  };
  const createQuestion = ({ a, b, answers }: Sum) =>
    createElement(
      'div',
      'set wide ask-adult',
      { role: 'group' },
      createElement(
        'span',
        '',
        {},
        t('people.question', { a, b }),
        isWrong ? createElement('small', 'err', { role: 'status' }, t('people.wrong')) : null,
      ),
      createElement(
        'div',
        'seg',
        {},
        ...answers.map((value) =>
          createElement('button', '', { type: 'button', onclick: () => answer(value) }, String(value)),
        ),
      ),
    );
  /** For the one who plays here: the profile of a child, or not. */
  const createProfile = () => {
    const isKnown = knownPeople().some(({ id }) => id === personInUse());
    if (!isKnown || isVisitor() || isUnknown()) return null;
    if (sum && isChild()) return createQuestion(sum);
    const set = (isOn: boolean) => (isOn ? setChild(true) : ask());
    return switchRow('people.isChild', { isOn: isChild, set, note: 'people.isChildNote' });
  };

  opened = sheet(
    () => {
      const people = knownPeople();
      return [
        heading('people.who'),
        paragraph('people.note'),
        people.length ? createElement('ul', 'people', {}, ...people.map(createPerson)) : null,
        hasRoomForPeople() ? null : paragraph('people.full'),
        createNewcomers(),
        createProfile(),
        backButton(),
      ].filter((part) => part !== null);
    },
    () => clearTimeout(timer),
    { className: 'people-window' },
  );
}
