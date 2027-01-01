// The window of the party and the friends: open questions, members, friends, the players who can be invited, blocked
// players, who may invite, and the link for a friend.
import { bondStep } from '../../../../shared/bond.ts';
import { Kind } from '../../../../shared/constants.ts';
import { type FriendInfo, INVITERS } from '../../../../shared/friends.ts';
import { PARTY_SIZE, type PartyCandidate, type PartyMember } from '../../../../shared/party.ts';
import type { PlayerRef } from '../../game/friends.ts';
import type { GameClient } from '../../game/game.ts';
import { actionOf } from '../../game/keys.ts';
import { colorOf, type Party } from '../../game/party.ts';
import type { Session } from '../../game/session.ts';
import { distance, type MessageKey, t } from '../../i18n/index.ts';
import { createPips } from '../bond.ts';
import { createElement, type IconName, icon } from '../dom.ts';
import { focusOn } from '../focus.ts';
import { createBadge, mateNote } from '../hud/party-panel.ts';
import { partyNewsText } from '../party-news.ts';
import { isChild } from '../people.ts';
import { bondSheet } from './bond-sheet.ts';
import { inviteSheet } from './invite-sheet.ts';
import { choiceRow } from './setting-rows.ts';
import { actionButton, backButton, closeSheet, heading, sheet } from './sheet.ts';

const LIST_INTERVAL_MS = 3000;
const REFRESH_MS = 200;
/** So long an invitation is shown as sent. The server says when it was declined. */
const ASKED_MS = 45_000;
/** A friend is only removed by a second press within this time. */
const CONFIRM_MS = 4000;

type Child = Node | string | null;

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
    if (key) focusOn(element.querySelector<HTMLElement>(`[data-key="${key}"]`));
  };
}

/** A line of a list: picture, name with a note below, and what can be done. */
const createRow = (picture: Node, name: string, note: string, ...actions: Child[]) =>
  createElement(
    'li',
    '',
    {},
    picture,
    createElement('span', '', {}, name, note ? createElement('small', '', {}, note) : null),
    createElement('span', 'do', {}, ...actions),
  );

const textButton = (key: string, label: MessageKey, onclick: () => void) =>
  createElement('button', 'btn', { type: 'button', 'data-key': key, onclick }, t(label));

function iconButton(key: string, symbol: IconName, label: MessageKey, name: string, onclick: () => void) {
  const title = t(label, { name });
  const className = symbol === 'befriend' ? 'px add' : 'px';
  const attributes = { type: 'button', 'data-key': key, title, 'aria-label': title, onclick };
  return createElement('button', className, attributes, icon(symbol));
}

const listOf = (rows: HTMLElement[]) => createElement('ul', 'pt', {}, ...rows);

export function partySheet(session: Session, game: GameClient, onClose: () => void) {
  const { party, friends } = game;
  const askedAt = new Map<number, number>();
  let lastAsked = 0;
  /** The friend whose removal waits for the second press, and until when. */
  let leaving = { key: '', until: 0 };
  party.news = null;

  const isAsked = (id: number) => Date.now() - (askedAt.get(id) ?? -ASKED_MS) < ASKED_MS;
  const isLeaving = (key: string) => leaving.key === key && Date.now() < leaving.until;
  const rangeTo = ({ x, y, z }: { x: number; y: number; z: number }) => {
    const own = party.ownPlace;
    return own ? Math.hypot(x - own.x, y - own.y, z - own.z) : 0;
  };
  const noteOf = (member: PartyMember) => {
    const mate = party.mates.find(({ n }) => n === member.n);
    return mate ? mateNote(mate, rangeTo(mate), session.kind) : t('party.you');
  };
  /** Whether this player can be asked to join, as far as the page knows. */
  const canJoin = ({ id, kind }: { id: number; kind: number }) =>
    id > 0 && kind === session.kind && party.members.length < PARTY_SIZE && !party.mateOf(id);

  // ---- buttons ----

  const createInvite = (id: number) => {
    if (isAsked(id)) return createElement('em', '', {}, t('party.asked'));
    return textButton(`i${id}`, 'party.invite', () => {
      askedAt.set(id, Date.now());
      lastAsked = id;
      party.invite(id);
      refresh();
    });
  };
  const createBefriend = (id: number, name: string) =>
    id > 0 && !friends.relationTo(id)
      ? iconButton(`f${id}`, 'befriend', 'party.befriend', name, () => friends.add({ id }))
      : null;
  const createBlock = (player: PlayerRef, key: string, name: string) =>
    iconButton(`b${key}`, 'block', 'party.blockPlayer', name, () => friends.block(player));
  /** The way to the window of the bond. It shows how strong the bond is. */
  const createBond = ({ n, name, bond }: PartyMember) => {
    const title = t('bond.open', { name });
    const onclick = () => bondSheet(game, { n, kind: session.kind, onBack: reopen, onLeave: onClose });
    const attributes = { type: 'button', 'data-key': `o${n}`, title, 'aria-label': title, style: `--k:${colorOf(n)}` };
    const pips = createPips(bondStep(bond?.points ?? 0));
    return createElement('button', 'px bond', { ...attributes, onclick }, icon('bond'), pips);
  };

  // ---- lines ----

  const createAsking = ({ key, name }: FriendInfo) =>
    createRow(
      icon('befriend'),
      name,
      t('party.asksFriendship'),
      textButton(`y${key}`, 'party.yes', () => friends.accept(key)),
      iconButton(`n${key}`, 'close', 'party.refuse', name, () => friends.remove(key)),
      createBlock({ key }, key, name),
    );

  const createMember = (member: PartyMember, index: number) => {
    const { n, id, name } = member;
    const note = [noteOf(member), index === 0 ? t('party.leads') : ''].filter(Boolean).join(' · ');
    const isOther = n !== party.me;
    return createRow(
      createBadge(name, colorOf(n)),
      name,
      note,
      isOther ? createBond(member) : null,
      isOther ? createBefriend(id, name) : null,
      isOther && party.isLeader ? iconButton(`x${n}`, 'close', 'party.remove', name, () => party.remove(n)) : null,
    );
  };

  const createFriend = (friend: FriendInfo) => {
    const { key, name, is, id } = friend;
    const remove = () => {
      if (is === 'friend' && !isLeaving(key)) leaving = { key, until: Date.now() + CONFIRM_MS };
      else friends.remove(key);
      refresh();
    };
    return createRow(
      icon('heart', id ? 'ic here' : 'ic'),
      name,
      friendNote(friend),
      is === 'friend' && canJoin(friend) && !isLeaving(key) ? createInvite(id) : null,
      isLeaving(key)
        ? textButton(`r${key}`, 'party.unfriendNow', remove)
        : iconButton(`r${key}`, 'close', is === 'friend' ? 'party.unfriend' : 'party.takeBack', name, remove),
    );
  };

  const createCandidate = ({ id, name, far, busy }: PartyCandidate) =>
    createRow(
      icon('friend'),
      name,
      distance(far),
      createBefriend(id, name),
      createBlock({ id }, String(id), name),
      busy ? createElement('em', '', {}, t('party.busy')) : createInvite(id),
    );

  const createBlocked = ({ key, name }: FriendInfo) =>
    createRow(
      icon('block'),
      name,
      '',
      textButton(`u${key}`, 'party.unblock', () => friends.unblock(key)),
    );

  // ---- sections ----

  const asking = createElement('section', 'pt-ask');
  const members = createElement('section', 'pt-in');
  const known = createElement('section', 'pt-friends');
  const others = createElement('section', 'pt-out');
  const blocked = createElement('section', 'pt-blocked');
  const news = createElement('p', 'pt-news', { role: 'status', 'aria-live': 'polite' });

  const updateAsking = createSection(asking, () => {
    const rows = friends.all('asks').map(createAsking);
    return rows.length ? [listOf(rows)] : [];
  });
  const updateMembers = createSection(members, () => {
    if (!party.members.length) return [createElement('p', '', {}, t('party.about'))];
    const size = createElement('small', '', {}, t('party.size', { n: party.members.length, max: PARTY_SIZE }));
    const title = createElement('h3', '', {}, t('party.title'), size);
    return [title, listOf(party.members.map(createMember)), actionButton('exit', 'party.leave', () => party.leave())];
  });
  /** Friends who are here come first, then the others, then those who have not answered yet. */
  const sortedFriends = () => {
    const list = friends.all('friend').sort((a, b) => a.name.localeCompare(b.name));
    return [...list.filter(({ id }) => id), ...list.filter(({ id }) => !id), ...friends.all('asked')];
  };
  const updateFriends = createSection(known, () => {
    const list = sortedFriends();
    const content = list.length ? listOf(list.map(createFriend)) : createElement('p', '', {}, t('party.noFriends'));
    return [createElement('h3', '', {}, t('party.friends')), content];
  });
  const updateOthers = createSection(others, () => {
    const candidates = party.candidates?.filter(({ id }) => friends.relationTo(id) !== 'friend');
    const content = candidates?.length
      ? listOf(candidates.map(createCandidate))
      : createElement('p', '', {}, t(candidates ? 'party.nobody' : 'party.searching'));
    return [createElement('h3', '', {}, t('party.others')), content];
  });
  const updateBlocked = createSection(blocked, () => {
    const rows = friends.all('blocked').map(createBlocked);
    return rows.length ? [createElement('h3', '', {}, t('party.blocked')), listOf(rows)] : [];
  });
  const updateNews = createSection(news, () => (party.news ? [partyNewsText(party.news.k, party.news.by)] : []));

  /** An invitation that came to nothing can be sent again. */
  let lastNews: Party['news'] = null;
  const readNews = () => {
    if (party.news === lastNews) return;
    lastNews = party.news;
    if (lastNews && FAILED.has(lastNews.k)) askedAt.delete(lastAsked);
  };

  const refresh = () => {
    readNews();
    const { list } = friends;
    const asked = [...askedAt.keys()].filter(isAsked);
    updateAsking(list);
    updateMembers([party.me, party.members, party.members.map(noteOf), list]);
    updateFriends([list, asked, party.members, isLeaving(leaving.key)]);
    updateOthers([party.members.length, party.candidates, asked, list]);
    updateBlocked(list);
    updateNews(party.news);
  };

  const reopen = () => partySheet(session, game, onClose);
  const createLink = () => actionButton('share', 'party.link', () => inviteSheet(session, reopen));
  const createInviters = () =>
    choiceRow(
      'party.inviters',
      friends.inviters,
      INVITERS.map((who) => [who, t(INVITER_LABELS[who])]),
      (who) => friends.letInvite(who),
    );
  /** Strangers and children do not find each other here. */
  const createLists = () => (isChild() ? [members] : [members, known, others, blocked, createInviters(), createLink()]);
  const opened = sheet(
    () => [heading('party.open'), asking, news, createElement('div', 'pt-lists', {}, ...createLists()), backButton()],
    onClose,
    { className: 'party-window' },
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
  const searching = setInterval(() => party.askForCandidates(), LIST_INTERVAL_MS);
  opened.dialog.addEventListener('close', () => {
    clearInterval(refreshing);
    clearInterval(searching);
    document.removeEventListener('keydown', onKeyDown, true);
  });
}

const INVITER_LABELS = { all: 'party.fromAll', friends: 'party.fromFriends', none: 'party.fromNobody' } as const;
/** News after which the last invitation is no longer open. */
const FAILED: ReadonlySet<string> = new Set(['declined', 'full', 'busy', 'wait', 'gone', 'closed']);

function friendNote({ is, id, kind }: FriendInfo): string {
  if (is === 'asked') return t('party.waiting');
  if (!id) return t('party.absent');
  return t(kind === Kind.hornet ? 'party.asHornet' : 'party.asBee');
}
