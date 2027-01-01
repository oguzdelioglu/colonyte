// What has happened in a family, as sentences: news for the moment, and the lines of its chronicle.
import type { ChronicleKind, ChronicleLine, FamilyNews } from '../../../../shared/family.ts';
import type { GoalKind } from '../../../../shared/goals.ts';
import { REPORT_HOURS } from '../../../../shared/reports.ts';
import { type MessageKey, t } from '../../i18n/index.ts';
import type { IconName } from '../dom.ts';
import { GOAL_LOOKS, goalText } from '../goals.ts';

/** What needs words. That the other one has agreed, the question itself shows. */
type NewsInWords = Exclude<FamilyNews, 'agreed'>;
/** `by` is a player or the family, so the texts get it under both names. */
const NEWS: Record<NewsInWords, MessageKey> = {
  asked: 'family.newsAsked',
  declined: 'bond.newsDeclined',
  busy: 'family.newsBusy',
  closed: 'party.newsClosed',
  gone: 'party.newsGone',
  full: 'family.newsFull',
  wait: 'family.newsWait',
  badName: 'family.newsBadName',
  founded: 'family.newsYouJoined',
  joined: 'family.lineJoined',
  youJoined: 'family.newsYouJoined',
  left: 'family.lineLeft',
  youLeft: 'family.newsYouLeft',
  removed: 'family.lineRemoved',
  youRemoved: 'family.newsYouRemoved',
  here: 'family.newsHere',
  changed: 'family.newsChanged',
  reported: 'chat.reported',
};

const hasWords = (k: FamilyNews): k is NewsInWords => Object.hasOwn(NEWS, k);

/** '' for news that needs no words, or that only a newer server knows. */
export const familyNewsText = (k: FamilyNews, by: string): string =>
  hasWords(k) ? t(NEWS[k], { name: by || t('work.aBee'), family: by, n: REPORT_HOURS }) : '';

const LINES: Record<ChronicleKind, { text: MessageKey; icon: IconName }> = {
  founded: { text: 'family.lineFounded', icon: 'seal' },
  joined: { text: 'family.lineJoined', icon: 'heart' },
  left: { text: 'family.lineLeft', icon: 'exit' },
  removed: { text: 'family.lineRemoved', icon: 'exit' },
  renamed: { text: 'family.lineRenamed', icon: 'seal' },
  played: { text: 'family.linePlayed', icon: 'star' },
  life: { text: 'family.lineLife', icon: 'album' },
  kin: { text: 'family.lineKin', icon: 'lineage' },
  level: { text: 'family.lineLevel', icon: 'up' },
  goal: { text: 'family.lineGoal', icon: 'flag' },
};

const isGoal = (what: string): what is GoalKind => Object.hasOwn(GOAL_LOOKS, what);

/** A line of the chronicle with its symbol. Null: it is of a kind that this page does not know. */
export function describeLine({ k, by, n, what }: ChronicleLine): { text: string; icon: IconName } | null {
  const look = Object.hasOwn(LINES, k) ? LINES[k] : undefined;
  if (!look || (k === 'goal' && !isGoal(what))) return null;
  const goal = isGoal(what) ? goalText(what, n) : '';
  return { text: t(look.text, { name: by || t('work.aBee'), n, family: what, goal }), icon: look.icon };
}
