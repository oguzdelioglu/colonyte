// Bots with names. They are always marked as bots, so that nobody takes them for a player.

/** Follows the name of every bot, wherever it appears. */
const BOT_MARK = ' · bot';

export const markedBotName = (name: string) => name + BOT_MARK;
/** The name without the mark, or null when it is not the name of a bot. */
export const plainBotName = (name: string): string | null =>
  name.endsWith(BOT_MARK) ? name.slice(0, -BOT_MARK.length) : null;

/** How many bots there are. Can be changed on the admin page. */
export interface BotSettings {
  /** There are always at least this many bees. Bots make up for missing players. */
  bees: number;
  /** Bot hornets in the warm seasons. Players on the side of the hornets take their places. */
  hornets: number;
  /** Bees with a name, which also fly further than the others. Every bot hornet has one. */
  named: number;
}

/** What can be set, from and to. */
export const BOT_LIMITS: Readonly<Record<keyof BotSettings, readonly [min: number, max: number]>> = {
  bees: [8, 60],
  hornets: [0, 6],
  named: [0, 60],
};

/** Settings from outside with every value inside its limits; what is missing or odd stays as it was. */
export function readBotSettings(value: unknown, before: BotSettings): BotSettings {
  const given = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const settings = { ...before };
  for (const name of Object.keys(BOT_LIMITS) as (keyof BotSettings)[]) {
    const wanted = given[name];
    const [min, max] = BOT_LIMITS[name];
    if (typeof wanted === 'number' && Number.isFinite(wanted))
      settings[name] = Math.min(max, Math.max(min, Math.round(wanted)));
  }
  return settings;
}
