// The chapters of an adventure on the stage: what it is about when it begins, and how it has ended.
import { CHAPTERS, flowerOf, type Tale } from '../../../../shared/adventures.ts';
import { chapterHeading, chapterText, storyText, t } from '../../i18n/index.ts';
import type { Announcement } from '../fest.ts';
import { lookName } from '../lineage/names.ts';
import { DUTY_ICON, storyIcon } from './symbols.ts';
import type { DoneMessage } from './task-card.ts';

/** How long each of them stays, in seconds: there is a sentence or two to read. */
const SECONDS = { beginning: 5.5, chapter: 4.5, adventure: 7 } as const;

/** A new chapter. `to`: the card, into which it flies in the end. */
export function beginningOf(tale: Tale, duty: string, to: Announcement['to']): Announcement {
  const { title, text } = chapterText(tale);
  return {
    kind: 'tale',
    small: chapterHeading(tale),
    title,
    sub: text,
    icon: DUTY_ICON[duty] ?? 'book',
    seconds: SECONDS.beginning,
    to,
  };
}

/** What has come of it. `rewards`: what the player gets, as finished markup. */
export function endingOf(tale: Tale, { k }: DoneMessage, rewards: string): Announcement {
  const [adventure, chapter] = tale;
  const { title, end } = chapterText(tale);
  const n = chapter + 1;
  if (n < CHAPTERS) {
    return {
      kind: 'done',
      small: t('adventures.chapterDone', { n, total: CHAPTERS }),
      title,
      sub: `<strong>${end}</strong>${rewards}`,
      icon: DUTY_ICON[k] ?? 'check',
      seconds: SECONDS.chapter,
    };
  }
  const flower = t(lookName('flower', flowerOf(adventure)));
  const prizes = [t('adventures.newFlower', { flower }), t('adventures.newPage')];
  return {
    kind: 'won',
    small: t('adventures.done'),
    title: storyText(adventure).title,
    sub: `<strong>${end}</strong>${prizes.map((prize) => `<span>${prize}</span>`).join('')}${rewards}`,
    icon: storyIcon(adventure),
    seconds: SECONDS.adventure,
    isFirst: true,
  };
}
