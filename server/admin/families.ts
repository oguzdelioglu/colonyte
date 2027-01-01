// The families for the admin page. Those with reports come first: their names have to be looked at.
import { type AdminFamily, MAX_FAMILIES_SHOWN } from '../../shared/admin.ts';
import { familyLevel, REPORTS_TO_HIDE } from '../../shared/family.ts';
import type { Family } from '../families.ts';
import type { Game } from '../game.ts';
import { currentWeek } from '../ranking.ts';

export function listFamilies(game: Game): { list: AdminFamily[]; count: number } {
  const { store, families } = game;
  const list = store.families.list(MAX_FAMILIES_SHOWN).flatMap(({ id }) => {
    const family = families.get(id);
    return family ? [describe(game, family)] : [];
  });
  return { list, count: store.families.count() };
}

function describe({ store, owned }: Game, family: Family): AdminFamily {
  const { id, name, emblem, color, points, week, weekPoints, founded, reporters, members } = family;
  return {
    id,
    name,
    emblem,
    color,
    level: familyLevel(points),
    points: Math.round(points),
    weekPoints: week === currentWeek() ? Math.round(weekPoints) : 0,
    founded: founded * 1000,
    reports: reporters.length,
    isHidden: reporters.length >= REPORTS_TO_HIDE,
    members: members.map(({ account, kind }) => {
      const entity = owned.get(account);
      return { key: account, name: entity?.name ?? store.accounts.nameOf(account), kind, here: !!entity?.client };
    }),
  };
}
