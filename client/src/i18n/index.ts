// Texts of the game in the language of the player. See locales/en for the source texts.

import { HINT_NAMES } from '../../../shared/actions.ts';
import { CHAPTERS, type Tale } from '../../../shared/adventures.ts';
import type { Tier } from '../../../shared/ranking.ts';
import { ZONE_KEYS } from '../../../shared/world.ts';
import { load, save } from '../ui/store.ts';
import { findMessage, formatMessage, formatNumber, formatPercent, formatShortNumber, formatTimeAgo } from './format.ts';
import { isLanguage, LANGUAGES, type Language, matchLanguage } from './languages.ts';
import type { Message, MessageKey, Messages, MessageValues } from './types.ts';

export type { MessageKey } from './types.ts';

/** Share of a cell level: 15 levels hold 0.35 g of honey or 0.2 g of pollen. */
const CELL_LEVELS = 15;
export const HONEY_GRAMS = 0.35;
export const POLLEN_GRAMS = 0.2;

const SAVED_AS = 'lang';

function startLanguage(): Language {
  const saved = load(SAVED_AS);
  return isLanguage(saved) ? saved : matchLanguage(navigator.languages ?? [navigator.language ?? '']);
}

let current = startLanguage();
const listeners: (() => void)[] = [];

export const language = (): Language => current;
export const languageInfo = () => LANGUAGES[current];
const messages = (): Messages => LANGUAGES[current].messages;

export function setLanguage(next: Language) {
  if (next === current) return;
  current = next;
  save(SAVED_AS, next);
  document.documentElement.lang = next;
  refreshTexts();
}

/** Everything that shows texts builds them again: in another language, or with the buttons of another gamepad. */
export function refreshTexts() {
  for (const listener of listeners) listener();
}

/** Calls the listener after every change of language, and when the texts have to be built again for another reason. */
export const onLanguageChange = (listener: () => void) => {
  listeners.push(listener);
};

const format = (message: Message, values?: MessageValues) => formatMessage(languageInfo(), message, values);

/** The text of a message, for example t('status.day', { d: 3 }). */
export const t = (key: MessageKey, values?: MessageValues): string => format(findMessage(messages(), key), values);

/** Looks a name up that comes from the server. It can be newer than this page, so an unknown name must not break it. */
function lookup<Table extends object>(table: Table, name: string | undefined): Table[keyof Table] | undefined {
  return name !== undefined && Object.hasOwn(table, name) ? table[name as keyof Table] : undefined;
}

// ---- names ----

/** The combs in the hive, as seen by a bee that comes in. */
const COMBS = {
  behind: 'combs.behind',
  left: 'combs.left',
  middle: 'combs.middle',
  right: 'combs.right',
} as const;

/** A hornet has names of its own for some jobs. */
export const jobName = (job: string, isHornet = false) =>
  format(
    (isHornet ? lookup(messages().hornetJobs, job) : undefined) ??
      lookup(messages().jobs, job) ??
      messages().app.unknown,
  );
export const deedName = (deed: string) => format(lookup(messages().deeds, deed) ?? '');
/** Title of a player in the ranking, by its position in TITLE_POINTS. */
export const titleName = (title: number) => format(messages().titles.list[title] ?? '');
/** Name of a tier of the ranking. */
export const tierName = (tier: Tier) => format(messages().tiers[tier]);
export const zoneName = (zone: number) => format(lookup(messages().places, ZONE_KEYS[zone]) ?? '');
/** Where a target in the hive is: on the other side of this comb, or on which one of the others. */
export const combPlaceName = (comb: keyof typeof COMBS, isFarSide: boolean) =>
  isFarSide ? t('combs.farSide', { comb: t(COMBS[comb]) }) : t(COMBS[comb]);
export const flowerName = (key: string | undefined) => format(lookup(messages().flowers, key) ?? '');
export const causeOfDeath = (cause: string) => format(lookup(messages().causes, cause) ?? messages().causes.unknown);
export const compassDirections = () => messages().compass.directions.map((direction) => format(direction));
/** Names that a player may take for a bee, and for a family. */
export const readyNames = () => messages().readyNames.map((name) => format(name));
export const readyFamilyNames = () => messages().familyNames.map((name) => format(name));

/** What the work key does right now. `name` is the bee it would act on, and most bees have none. */
export function workLabel(hint: number, name = ''): string {
  const { app, work } = messages();
  const key = HINT_NAMES[hint];
  if (key === undefined) return format(app.unknown);
  const unnamed = name ? undefined : lookup(work, `${key}Unnamed`);
  return format(unnamed ?? lookup(work, key) ?? '', { name });
}

// ---- tasks and events ----

export interface TitledText {
  title: string;
  text: string;
}
const ANYWHERE = ZONE_KEYS.length - 1;
/** Lessons of a hornet are numbered from here. */
const HORNET_LESSONS_FROM = 20;
/** Step of a task that is not a lesson. */
export const NO_LESSON = 99;

/** Without an entry it is something that only a newer server knows. */
const titled = (entry: { title: Message; text: Message } | undefined, zone: number): TitledText => {
  if (!entry) return { title: t('app.unknown'), text: t('app.unknownNote') };
  const values = { place: zoneName(zone) };
  return { title: format(entry.title, values), text: format(entry.text, values) };
};

export function taskText(duty: string, step: number, zone = ANYWHERE): TitledText {
  const { lessons, hornetLessons, duties } = messages().tasks;
  return titled(lessons[step] ?? hornetLessons[step - HORNET_LESSONS_FROM] ?? lookup(duties, duty), zone);
}

export interface StoryText {
  title: string;
  about: string;
}
/** An adventure for two. */
export function storyText(adventure: string): StoryText {
  const story = lookup(messages().stories, adventure);
  return { title: format(story?.title ?? messages().app.unknown), about: format(story?.about ?? '') };
}

export interface ChapterText extends TitledText {
  /** What is told when it is finished. */
  end: string;
}
export function chapterText([adventure, chapter]: Tale): ChapterText {
  const text = lookup(messages().stories, adventure)?.chapters[chapter];
  return { ...titled(text, ANYWHERE), end: format(text?.end ?? '') };
}
/** "The lost sister · Chapter 2 of 4" */
export const chapterHeading = ([adventure, chapter]: Tale) =>
  t('adventures.heading', { adventure: storyText(adventure).title, n: chapter + 1, total: CHAPTERS });

/** What a task is about. As the chapter of an adventure it tells a part of the story. */
export const dutyText = ({ k, step, zone, tale }: { k: string; step: number; zone?: number; tale?: Tale }) =>
  tale ? chapterText(tale) : taskText(k, step, zone);

/** Position in the lessons, counted from 1, or null for an ordinary task. */
export function lessonProgress(step: number): { n: number; total: number } | null {
  const { lessons, hornetLessons } = messages().tasks;
  if (step < lessons.length) return { n: step + 1, total: lessons.length };
  const hornetStep = step - HORNET_LESSONS_FROM;
  if (hornetStep >= 0 && hornetStep < hornetLessons.length) return { n: hornetStep + 1, total: hornetLessons.length };
  return null;
}

/** `isHornet`: for the players of the other side, who sometimes want the opposite. */
export function eventText(event: string, zone = ANYWHERE, isHornet = false): TitledText {
  const { events, hornetEvents } = messages().tasks;
  const ofHornets = isHornet ? lookup(hornetEvents, event) : undefined;
  return titled(ofHornets ?? lookup(events, event), zone);
}

// ---- numbers and units ----

export const amount = (value: number, decimals = 0) => formatNumber(languageInfo(), value, decimals);
/** With at most this many decimals: 4, 4.2. */
export const shortAmount = (value: number, decimals = 0) => formatShortNumber(languageInfo(), value, decimals);
export const percent = (share: number) => formatPercent(languageInfo(), share);
/** With at most this many decimals: 4%, 4.2%. */
export const exactPercent = (share: number, decimals = 1) => formatPercent(languageInfo(), share, decimals);

/** Kilograms in a number of cell levels. */
export const kilograms = (levels: number, gramsPerCell = HONEY_GRAMS) =>
  amount(((levels / CELL_LEVELS) * gramsPerCell) / 1000, 2);

/** A distance in world units, which are centimetres. */
export function distance(centimetres: number): string {
  if (centimetres < 95) return `${Math.max(1, Math.round(centimetres / 5) * 5)} cm`;
  return `${amount(centimetres / 100, centimetres < 950 ? 1 : 0)} m`;
}

/** A measured time in seconds, from milliseconds: 28.40 s. */
export const raceTime = (ms: number, decimals = 2) => t('actions.seconds', { n: amount(ms / 1000, decimals) });

export const lowerCase = (text: string) => text.toLocaleLowerCase(languageInfo().locale);
/** How long ago something was: 5 minutes ago, yesterday, 3 weeks ago. */
export const timeAgo = (seconds: number) => formatTimeAgo(languageInfo(), seconds);
/** A moment, for example '31 Dec, 14:05'. */
export const dateAndTime = (date: Date) =>
  date.toLocaleString(languageInfo().locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** The days from one moment to another, for example '21–27 Dec'. Weeks begin and end in UTC. */
export const dateRange = (from: Date, to: Date) =>
  new Intl.DateTimeFormat(languageInfo().locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).formatRange(
    from,
    to,
  );
export const longDate = (date: Date) =>
  date.toLocaleDateString(languageInfo().locale, { day: 'numeric', month: 'long', year: 'numeric' });
const MS_PER_DAY = 86_400_000;
/** A day counted from 1970. Noon is on the same day in every time zone. */
export const dayName = (day: number) => longDate(new Date((day + 0.5) * MS_PER_DAY));
