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
  champion: 'queen',
  year: 'sun',
  event: 'flag',
  won: 'check',
  lost: 'alarm',
  season: 'sun',
  colony: 'hex',
  nest: 'nest',
};

export function newsText({ what, name, note = '' }: ChatLine, isHornet = false): string {
  const event = () => eventText(note, undefined, isHornet);
  switch (what) {
    case 'join':
      return t('chat.newsJoin', { name });
    case 'death':
      return t('chat.newsDeath', { name, cause: causeOfDeath(note) });
    case 'title':
      return t('chat.newsTitle', { name, title: titleName(Number(note)) });
    case 'leader':
      return t('chat.newsLeader', { name });
    case 'champion':
      return t('chat.newsChampion', { name: note });
    case 'year':
      return t('chat.newsYear', { n: note });
    case 'event':
      return t('chat.newsEvent', { title: event().title });
    case 'won':
      return t('chat.newsWon', { title: event().title });
    case 'lost':
      return t('chat.newsLost', { title: event().title });
    case 'season': {
      const season = SEASONS[Number(note)];
      return season ? t('chat.newsSeason', { season: t(season) }) : '';
    }
    case 'colony': {
      const notice = colonyNotice(note);
      return notice ? t(notice.text) : '';
    }
    case 'nest':
      return nestNews(note);
    default:
      return '';
  }
}

/** note: what has happened to the nest of the hornets, and how many storeys it has. */
function nestNews(note: string): string {
  const [event, storeys] = note.split(' ');
  const n = Number(storeys);
  if (event === 'founded') return t('chat.newsNestFounded');
  if (event === 'grown') return t('chat.newsNestGrown', { n });
  return event === 'ended' ? t('chat.newsNestEnded', { n }) : '';
}

/** Class with the colour of the line. */
function lineClass({ ch, kind, me }: ChatLine): string {
  const side = kind === Kind.hornet ? ' hornet' : '';
  return `cl c-${ch}${ch === 'side' ? side : ''}${me ? ' me' : ''}`;
}

/**
 * isHornet: the side of the reader. onName: what a press on the name does; without it the name is plain text. Null for
 * news that this page cannot word.
 */
export function createLine(line: ChatLine, isHornet: boolean, onName?: (row: HTMLElement) => void): HTMLElement | null {
  if (line.ch === 'news') {
    const text = newsText(line, isHornet);
    if (!text || !line.what) return null;
    return createElement('li', lineClass(line), { 'data-n': line.n }, icon(NEWS_ICONS[line.what]), text);
  }
  const row = createElement('li', lineClass(line), { 'data-n': line.n });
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
