// Who may use the chat. Before the first message everybody accepts its rules and says in which year they were born. The
// page works out the age group from that, and only the group is sent and stored.

/** Each group begins with this age and ends where the next one begins. 0: younger than all others. */
export const AGE_GROUPS = [0, 13, 14, 15, 16, 18] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];

/** The age from which the chat is open, unless the country is listed below. */
const USUAL_AGE: AgeGroup = 13;
/**
 * Here the chat opens later: the law lets people decide about their own data only from this age, or wants a parent to
 * agree before a minor exchanges messages with others, and the game has no way to ask a parent. Where sources differ, the
 * higher age counts; a country with different rules in its provinces has the strictest of them. Collected on 1 January
 * 2027 from overviews, not from the laws themselves, and no lawyer has checked it (see legal/LEGAL_REVIEW.md).
 */
export const LATER_CHAT: readonly { age: AgeGroup; countries: readonly string[] }[] = [
  { age: 14, countries: ['AT', 'BG', 'CA', 'CN', 'CY', 'ES', 'IT', 'KR', 'LT'] },
  { age: 15, countries: ['CZ', 'DK', 'FR', 'GR', 'JP', 'SI'] },
  { age: 16, countries: ['DE', 'HR', 'HU', 'IE', 'LI', 'LU', 'MT', 'NL', 'PL', 'RO', 'SK'] },
  { age: 18, countries: ['AE', 'BR', 'ID', 'IN', 'NG', 'SA', 'ZA'] },
];
const AGES: ReadonlyMap<string, AgeGroup> = new Map(
  LATER_CHAT.flatMap(({ age, countries }) => countries.map((country): [string, AgeGroup] => [country, age])),
);

/**
 * For so long nobody is asked again who is too young (ms): nobody tries years until one fits, and whoever has a birthday
 * soon does not wait for long.
 */
const ANSWER_HOLDS_MS = 30 * 86_400_000;

/** What a player has answered before the first message. */
export interface ChatAnswer {
  age: AgeGroup;
  /** ms since 1970: when the rules were accepted */
  at: number;
}

/** What stands between a player and the chat. ask: the rules and the question for the age. closed: too young. */
export type ChatGate = 'open' | 'ask' | 'closed';

/** The age from which the chat is open in a country; '' when nobody knows the country. */
export const chatAge = (country: string): AgeGroup => AGES.get(country) ?? USUAL_AGE;

/** Whether somebody has said that they are younger than the chat asks for. */
export const isTooYoung = (answer: ChatAnswer | undefined, country: string): boolean =>
  !!answer && answer.age < chatAge(country);

export function chatGate(answer: ChatAnswer | undefined, country: string, now: number): ChatGate {
  if (!answer) return 'ask';
  if (!isTooYoung(answer, country)) return 'open';
  return now - answer.at < ANSWER_HOLDS_MS ? 'closed' : 'ask';
}

/** The group of an age in years. */
export const groupOf = (age: number): AgeGroup => AGE_GROUPS.findLast((first) => age >= first) ?? 0;

/**
 * The group of somebody who was born in this year. month: 1 to 12, when it is known. Null: the month decides, so the page
 * has to ask for it as well.
 */
export function groupOfBirth(today: Date, year: number, month?: number): AgeGroup | null {
  const age = today.getFullYear() - year;
  // whoever has the birthday in this month may still be waiting for it
  if (month !== undefined) return groupOf(month <= today.getMonth() ? age : age - 1);
  const group = groupOf(age);
  return group === groupOf(age - 1) ? group : null;
}
