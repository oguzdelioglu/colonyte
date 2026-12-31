// The window of the party: its members, the players who can be invited, and the link for a friend.
import { PARTY_SIZE, type PartyCandidate, type PartyMember } from '../../../../shared/party.ts';
import { actionOf } from '../../game/keys.ts';
import { colorOf, type Party } from '../../game/party.ts';
import type { Session } from '../../game/session.ts';
import { distance, t } from '../../i18n/index.ts';
import { createElement, icon } from '../dom.ts';
import { createBadge, mateNote } from '../hud/party-panel.ts';
import { partyNewsText } from '../party-news.ts';
import { inviteSheet } from './invite-sheet.ts';
import { actionButton, backButton, closeSheet, heading, sheet } from './sheet.ts';

const LIST_INTERVAL_MS = 3000;
const REFRESH_MS = 200;
/** So long an invitation is shown as sent. The server says when it was declined. */
const ASKED_MS = 45_000;

/** Fills an element again only when `state` has changed, and keeps the focus on the same button. */
function createSection(element: HTMLElement, build: () => (Node | string)[]) {
  let shown = '';
  return (state: unknown) => {
    const now = JSON.stringify(state);
    if (now === shown) return;
    shown = now;
    const focused = element.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const key = focused?.dataset.key;
    element.replaceChildren(...build());
    if (key) element.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true });
  };
}

export function partySheet(session: Session, party: Party, onClose: () => void) {
  const askedAt = new Map<number, number>();
  let lastAsked = 0;
  party.news = null;

  const isAsked = (id: number) => Date.now() - (askedAt.get(id) ?? -ASKED_MS) < ASKED_MS;
  const rangeTo = ({ x, y, z }: { x: number; y: number; z: number }) => {
    const own = party.ownPlace;
    return own ? Math.hypot(x - own.x, y - own.y, z - own.z) : 0;
  };
  const noteOf = (member: PartyMember) => {
    const mate = party.mates.find(({ n }) => n === member.n);
    return mate ? mateNote(mate, rangeTo(mate), session.kind) : t('party.you');
  };

  const createMember = (member: PartyMember, index: number) => {
    const isLeader = index === 0;
    const canRemove = party.isLeader && member.n !== party.me;
    const label = t('party.remove', { name: member.name });
    return createElement(
      'li',
      '',
      {},
      createBadge(member.name, colorOf(member.n)),
      createElement(
        'span',
        '',
        {},
        member.name,
        createElement('small', '', {}, [noteOf(member), isLeader ? t('party.leads') : ''].filter(Boolean).join(' · ')),
      ),
      canRemove
        ? createElement(
            'button',
            'px',
            {
              type: 'button',
              'data-key': `x${member.n}`,
              title: label,
              'aria-label': label,
              onclick: () => party.remove(member.n),
            },
            icon('close'),
          )
        : null,
    );
  };

  const createCandidate = ({ id, name, far, busy }: PartyCandidate) => {
    const isWaiting = !busy && isAsked(id);
    const invite = () => {
      askedAt.set(id, Date.now());
      lastAsked = id;
      party.invite(id);
      refresh();
    };
    return createElement(
      'li',
      '',
      {},
      icon('friend'),
      createElement('span', '', {}, name, createElement('small', '', {}, distance(far))),
      busy || isWaiting
        ? createElement('em', '', {}, t(busy ? 'party.busy' : 'party.asked'))
        : createElement('button', 'btn', { type: 'button', 'data-key': `i${id}`, onclick: invite }, t('party.invite')),
    );
  };

  const size = createElement('small');
  const members = createElement('section', 'pt-in');
  const others = createElement('section', 'pt-out');
  const news = createElement('p', 'pt-news', { role: 'status', 'aria-live': 'polite' });

  const updateMembers = createSection(members, () => {
    if (!party.members.length) return [createElement('p', '', {}, t('party.about'))];
    return [
      createElement('ul', 'pt', {}, ...party.members.map(createMember)),
      actionButton('exit', 'party.leave', () => party.leave()),
    ];
  });
  const updateOthers = createSection(others, () => {
    const { candidates } = party;
    if (party.members.length >= PARTY_SIZE) return [];
    const list = candidates?.length
      ? createElement('ul', 'pt', {}, ...candidates.map(createCandidate))
      : createElement('p', '', {}, t(candidates ? 'party.nobody' : 'party.searching'));
    return [createElement('h3', '', {}, t('party.others')), list];
  });
  const updateNews = createSection(news, () => (party.news ? [partyNewsText(party.news.k, party.news.by)] : []));
  const updateSize = createSection(size, () =>
    party.members.length ? [t('party.size', { n: party.members.length, max: PARTY_SIZE })] : [],
  );

  /** An invitation that came to nothing can be sent again. */
  let lastNews: Party['news'] = null;
  const readNews = () => {
    if (party.news === lastNews) return;
    lastNews = party.news;
    if (lastNews?.k !== 'invited' && lastNews?.k !== 'joined') askedAt.delete(lastAsked);
  };

  const refresh = () => {
    readNews();
    updateSize(party.members.length);
    updateMembers([party.me, party.members, party.members.map(noteOf)]);
    updateOthers([party.members.length, party.candidates, party.candidates?.map(({ id }) => isAsked(id))]);
    updateNews(party.news);
  };

  const reopen = () => partySheet(session, party, onClose);
  const opened = sheet(
    () => {
      const title = heading('party.title');
      title.append(size);
      return [
        title,
        members,
        news,
        others,
        actionButton('share', 'party.link', () => inviteSheet(session, reopen)),
        backButton(),
      ];
    },
    onClose,
    'party-window',
  );
  // the button that had the focus may be gone, so the whole page listens
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.repeat || actionOf(event.code) !== 'party') return;
    // the game would open the window again
    event.stopPropagation();
    closeSheet();
  };
  document.addEventListener('keydown', onKeyDown, true);
  party.askForCandidates();
  refresh();
  const refreshing = setInterval(refresh, REFRESH_MS);
  const asking = setInterval(() => party.askForCandidates(), LIST_INTERVAL_MS);
  opened.dialog.addEventListener('close', () => {
    clearInterval(refreshing);
    clearInterval(asking);
    document.removeEventListener('keydown', onKeyDown, true);
  });
}
