// How a login has gone: who is here now, whom the login opens, and who else in this browser it could open. A login that
// nobody has used yet asks whose it is.
import type { LoginEndAnswer, LoginResult, LoginWay } from '../../../../shared/login.ts';
import type { KeyHolder } from '../../../../shared/people.ts';
import { colorOf } from '../../game/party.ts';
import type { Session } from '../../game/session.ts';
import { t } from '../../i18n/index.ts';
import { backUpKeys } from '../../net/account-keys.ts';
import { endLogin } from '../../net/login.ts';
import { countMilestone } from '../../usage/analytics.ts';
import { type Attributes, createElement, icon, setText } from '../dom.ts';
import { createBadge } from '../hud/party-panel.ts';
import { WAY_NAMES } from '../login/ways.ts';
import { addPeople, browserKeys, isUnknown, keyHolders, placeOfKey } from '../people.ts';
import { usePerson } from '../storage.ts';
import { type LoginOptions, loginSheet, problemText } from './login-sheet.ts';
import { closeSheet, heading, paragraph, sheet } from './sheet.ts';

const className = 'login-window';

/** Somebody in the list, with what can be done with them. */
function personRow(holder: KeyHolder, index: number, action: Node | null, attributes: Attributes | null = null) {
  const name = holder.name || t('people.newPlayer');
  const note = holder.child ? createElement('small', '', {}, t('people.child')) : null;
  const content = [createBadge(name, colorOf(index + 1)), createElement('span', '', {}, name, note), action];
  return attributes
    ? createElement('button', 'who', { type: 'button', ...attributes }, ...content)
    : createElement('div', 'who', {}, ...content);
}

/** Back from Google, Apple or Steam. */
export async function finishLogin(session: Session) {
  resultSheet(session, await endLogin(browserKeys(session.token)), {});
}

export function resultSheet(session: Session, answer: LoginEndAnswer, options: LoginOptions) {
  if ('problem' in answer) loginSheet(session, options, answer.problem);
  else if ('isNew' in answer) whoseSheet(session, answer.way, options);
  else welcomeSheet(session, answer, options);
}

/** Nobody has used this login before. */
function whoseSheet(session: Session, way: LoginWay, options: LoginOptions) {
  const holders = keyHolders();
  const finish = async (more: { for?: string[]; fresh?: 1 }) => {
    const answer = await endLogin({ ...browserKeys(session.token), ...more });
    if ('problem' in answer) {
      note.className = 'm-note err';
      setText(note, problemText(answer.problem));
      if (answer.problem === 'late') loginSheet(session, options, 'late');
      return;
    }
    resultSheet(session, answer, options);
  };
  const note = createElement('p', 'm-note', { role: 'status' });
  // nobody plays here yet: there is nothing to ask
  if (!holders.length) {
    void finish({ fresh: 1 });
    return;
  }
  // whoever plays here right now, but never by accident somebody else
  const chosen = new Set(holders.filter(({ key }) => key === session.token).map(({ key }) => key));
  sheet(
    () => {
      const save = createElement(
        'button',
        'btn go',
        { type: 'button', disabled: !chosen.size, onclick: () => void finish({ for: [...chosen] }) },
        t('login.link'),
      );
      const rows = holders.map((holder, index) => {
        const show = () => {
          const isChosen = chosen.has(holder.key);
          line.className = isChosen ? 'here' : '';
          button.setAttribute('aria-pressed', String(isChosen));
          save.disabled = !chosen.size;
        };
        const onclick = () => {
          if (!chosen.delete(holder.key)) chosen.add(holder.key);
          show();
        };
        const button = personRow(holder, index, icon('check'), { onclick });
        const line = createElement('li', '', {}, button);
        show();
        return line;
      });
      return [
        heading('login.whose'),
        createElement('p', '', {}, t('login.whoseNote', { way: t(WAY_NAMES[way]) })),
        createElement('ul', 'people choice', {}, ...rows),
        note,
        save,
        createElement(
          'button',
          'btn',
          { type: 'button', onclick: () => void finish({ fresh: 1 }) },
          icon('wing'),
          t('login.fresh'),
        ),
      ];
    },
    options.onClose,
    { className },
  );
}

function welcomeSheet(session: Session, result: LoginResult, options: LoginOptions) {
  const { way, linked } = result;
  let { people } = result;
  const isHere = people.some(({ key }) => key === session.token);
  const isFresh = linked.length === 1 && people.length === 1 && !people[0]?.name;
  const left = result.left + addPeople(people);
  void backUpKeys(keyHolders());
  const arrival = linked.length ? 'linked' : 'opened';
  countMilestone('login', { way, what: isFresh ? 'new' : arrival });
  session.noteLogin();

  // in the game nobody takes the place of somebody else
  const canSwitch = !options.saves;
  const play = (key: string) => {
    const place = placeOfKey(key);
    if (place === null || key === session.token) return;
    usePerson(place);
    session.switchPerson();
  };
  // somebody new, and the only one of the login when nobody has played here, need not be asked
  const isAlone = people.length === 1 && (isFresh || !session.token || isUnknown());
  if (canSwitch && !isHere && isAlone) play(people[0]!.key);
  const mayChoose = canSwitch && !isHere && !isAlone && people.length > 0;

  const choose = (key: string) => {
    play(key);
    closeSheet();
  };
  const opened = sheet(
    () => {
      const keys = new Set(people.map(({ key }) => key));
      const others = keyHolders().filter(({ key }) => !keys.has(key));
      const add = async (holder: KeyHolder) => {
        const answer = await endLogin({ ...browserKeys(session.token), for: [holder.key] });
        if (!('people' in answer)) {
          const isOver = 'problem' in answer ? answer.problem : 'failed';
          loginSheet(session, options, isOver);
          return;
        }
        people = answer.people;
        opened.box.replaceChildren(...opened.build());
      };
      const isSaved = linked.length > 0;
      const title = isSaved && !isFresh ? 'login.savedTitle' : 'login.welcomeTitle';
      return [
        heading(isFresh ? 'login.freshTitle' : title),
        isFresh
          ? paragraph('login.freshNote')
          : createElement(
              'p',
              '',
              {},
              mayChoose ? t('login.welcomeNote') : t('login.savedNote', { way: t(WAY_NAMES[way]) }),
            ),
        isFresh
          ? null
          : createElement(
              'ul',
              'people',
              {},
              ...people
                .filter(({ key }) => placeOfKey(key) !== null || key === session.token)
                .map((holder, index) =>
                  createElement(
                    'li',
                    mayChoose ? '' : 'here',
                    {},
                    personRow(
                      holder,
                      index,
                      icon(mayChoose ? 'play' : 'check'),
                      mayChoose ? { onclick: () => choose(holder.key) } : null,
                    ),
                  ),
                ),
            ),
        left ? createElement('p', '', {}, t('login.noRoom', { n: left })) : null,
        ...(others.length
          ? [
              createElement('h3', '', {}, t('login.alsoTitle')),
              paragraph('login.alsoNote'),
              createElement(
                'ul',
                'people',
                {},
                ...others.map((holder, index) =>
                  createElement(
                    'li',
                    '',
                    {},
                    personRow(holder, people.length + index, null),
                    createElement('button', 'btn', { type: 'button', onclick: () => void add(holder) }, t('login.add')),
                  ),
                ),
              ),
            ]
          : []),
        mayChoose
          ? null
          : createElement('button', 'btn go', { type: 'button', onclick: () => closeSheet() }, t('login.goOn')),
      ].filter((part) => part !== null);
    },
    options.onClose,
    { className },
  );
}
