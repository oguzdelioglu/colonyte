// Lines of the chat: a message with the sign of the place and the name, or a piece of news as a sentence.
import type { ChatLine, NewsKind } from '../../../../shared/chat.ts';
import { Kind } from '../../../../shared/constants.ts';
import { causeOfDeath, eventText, t, titleName } from '../../i18n/index.ts';
import { createElement, type IconName, icon } from '../dom.ts';
import { createBadge } from '../league/badge.ts';
import { SEASONS } from '../seasons.ts';
import { colonyNotice } from './colony-notices.ts';

const NEWS_ICONS: Record<NewsKind, IconName> = {
  join: 'wing',
  death: 'skull',
  title: 'star',
  leader: 'queen',
  event: 'flag',
  won: 'check',
  lost: 'alarm',
  season: 'sun',
  colony: 'hex',
};

export function newsText({ what, name, note = '' }: ChatLine): string {
  switch (what) {
    case 'join':
      return t('chat.newsJoin', { name });
    case 'death':
      return t('chat.newsDeath', { name, cause: causeOfDeath(note) });
    case 'title':
      return t('chat.newsTitle', { name, title: titleName(Number(note)) });
    case 'leader':
      return t('chat.newsLeader', { name });
    case 'event':
      return t('chat.newsEvent', { title: eventText(note).title });
    case 'won':
      return t('chat.newsWon', { title: eventText(note).title });
    case 'lost':
      return t('chat.newsLost', { title: eventText(note).title });
    case 'season': {
      const season = SEASONS[Number(note)];
      return season ? t('chat.newsSeason', { season: t(season) }) : '';
    }
    case 'colony': {
      const notice = colonyNotice(note);
      return notice ? t(notice.text) : '';
    }
    default:
      return '';
  }
}

/** Class with the colour of the line. */
function lineClass({ ch, kind, me }: ChatLine): string {
  const side = kind === Kind.hornet ? ' hornet' : '';
  return `cl c-${ch}${ch === 'side' ? side : ''}${me ? ' me' : ''}`;
}

/** onName: what a press on the name does; without it the name is plain text. Null for news that this page cannot word. */
export function createLine(line: ChatLine, onName?: (row: HTMLElement) => void): HTMLElement | null {
  if (line.ch === 'news') {
    const text = newsText(line);
    if (!text || !line.what) return null;
    return createElement('li', lineClass(line), {}, icon(NEWS_ICONS[line.what]), text);
  }
  const row = createElement('li', lineClass(line));
  const mark = line.kind === Kind.hornet && line.ch !== 'side' ? icon('hornet', 'ic hornet') : null;
  const canPress = onName && !line.me;
  const name = canPress
    ? createElement('button', 'who', { type: 'button', tabindex: -1, onclick: () => onName(row) }, line.name)
    : createElement('b', 'who', {}, line.name);
  const parts = [line.place ? createBadge(line.place) : null, mark, name];
  row.append(...parts.filter((part) => part !== null), createElement('span', 'tx', {}, line.m ?? ''));
  if (line.ch === 'party') row.title = t('chat.party');
  if (line.ch === 'family') row.title = t('chat.family');
  if (line.ch === 'side') row.title = t(line.kind === Kind.hornet ? 'chat.hornets' : 'chat.bees');
  return row;
}

/** Something the page itself has to say. */
export const createNote = (text: string) => createElement('li', 'cl c-note', {}, icon('chat'), text);
