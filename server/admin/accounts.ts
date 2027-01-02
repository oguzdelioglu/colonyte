// The accounts for the admin page: the list with its filters, and everything about a single one.
import type { AccountQuery, AdminAccount, AdminAccountDetail, AdminLife } from '../../shared/admin.ts';
import { bondStep } from '../../shared/bond.ts';
import { JOBS, type Job, Kind } from '../../shared/constants.ts';
import { familyLevel } from '../../shared/family.ts';
import { MIN_POINTS, type Period } from '../../shared/ranking.ts';
import type { AccountRow } from '../accounts.ts';
import { type Entity, levelFor, MAX_HP, type SavedLife } from '../entity.ts';
import type { Game } from '../game.ts';
import { levelOf } from '../lineage.ts';
import { currentWeek, pointsOf, type Tally, talliesOf } from '../ranking.ts';

const VISITS_SHOWN = 20;
const NEIGHBOURS_SHOWN = 12;
const BONDS_SHOWN = 12;
const USUAL_HEALTH = 100;

export function listAccounts({ clients, store }: Game, query: AccountQuery) {
  const online = [...clients].flatMap(({ account }) => (account ? [account.id] : []));
  const { rows, counts, kinds } = store.accounts.find(query, online);
  const here = new Set(online);
  return {
    query,
    counts,
    kinds,
    countries: store.accounts.countries(),
    sources: store.visits.sources(),
    list: rows.map((row) => summarize(row, here)),
  };
}

function summarize({ id, profile, updated, isBanned, ...last }: AccountRow, online: ReadonlySet<string>): AdminAccount {
  return {
    ...last,
    key: id,
    name: profile.name,
    points: pointsOf(talliesOf(profile).all),
    lives: profile.meta.lives,
    seen: Math.max(profile.meta.seen * 1000, updated),
    online: online.has(id),
    banned: isBanned,
  };
}

export function describeAccount(game: Game, key: string): AdminAccountDetail | null {
  const { store, clients } = game;
  const row = store.accounts.get(key);
  if (!row) return null;
  const connections = [...clients].filter(({ account }) => account?.id === key);
  for (const { visit } of connections) if (visit) store.visits.extend(visit);
  const entity = connections.find((client) => client.entity?.owner)?.entity ?? null;
  // whoever plays is further than what was stored last
  const profile = entity?.owner?.profile ?? row.profile;
  const { meta } = profile;
  const { all, week } = talliesOf(profile);
  const { visits, seconds } = store.visits.sumOf(key);
  const placeOf = (period: Period, tally: Tally) => {
    const points = pointsOf(tally);
    return points < MIN_POINTS || row.isBanned || meta.child
      ? 0
      : store.placeOf(points, period, currentWeek(), MIN_POINTS);
  };
  return {
    account: summarize({ ...row, profile }, new Set(connections.length ? [key] : [])),
    first: meta.from ?? null,
    bee: describeLife(profile.bee, Kind.bee, entity),
    hornet: describeLife(profile.hornet, Kind.hornet, entity),
    best: Math.max(meta.best, entity?.age ?? 0),
    lineage: levelOf(profile),
    entries: Object.keys(meta.lineage?.book ?? {}).length,
    weekPoints: pointsOf(week),
    place: placeOf('all', all),
    weekPlace: placeOf('week', week),
    deeds: Object.fromEntries(Object.entries(all.deeds).map(([deed, count]) => [deed, Math.floor(count)])),
    friends: (meta.friends ?? []).filter(({ is }) => is === 'friend').map(({ name }) => name),
    party: game.parties.matesOf(key).map(({ account, name }) => ({
      key: account,
      name,
      step: bondStep(game.bonds.infoOf(key, account).points),
    })),
    family: describeFamily(game, key),
    bonds: describeBonds(game, key),
    inviters: meta.inviters ?? 'all',
    logins: store.logins.of(key),
    visits: store.visits.of(key, VISITS_SHOWN).map(({ lang, ...visit }) => visit),
    visitCount: visits,
    playSeconds: seconds,
    neighbours: store.visits
      .neighboursOf(key, NEIGHBOURS_SHOWN)
      .map((id) => ({ key: id, name: store.accounts.nameOf(id) })),
    ban: store.findBan('player', key),
    muted: (meta.muted ?? 0) > Date.now() ? meta.muted! : 0,
  };
}

function describeFamily({ store, families }: Game, key: string): AdminAccountDetail['family'] {
  const family = families.get(store.families.idOf(key));
  return family && { name: family.name, level: familyLevel(family.points) };
}

function describeBonds({ store }: Game, key: string): AdminAccountDetail['bonds'] {
  return store.bonds
    .of(key)
    .map(({ other, points }) => ({ key: other, name: store.accounts.nameOf(other), step: bondStep(points) }))
    .filter(({ step }) => step > 0)
    .slice(0, BONDS_SHOWN);
}

/** The life that is being lived, if it is one of this kind, otherwise the stored one. */
function describeLife(stored: SavedLife | null, kind: number, entity: Entity | null): AdminLife | null {
  const life = entity?.alive && entity.kind === kind ? entity.save() : stored;
  if (!life) return null;
  const { age = 0, hp = 0, energy = 0, xp = {}, perks = [], trait = '', born = 0, stat = {} } = life;
  return {
    age,
    hp: Math.round((hp / (MAX_HP[kind] ?? USUAL_HEALTH)) * 100),
    energy: Math.round(energy),
    levels: Object.fromEntries(JOBS.map((job) => [job, levelFor(xp[job] ?? 0)])) as Record<Job, number>,
    perks,
    trait,
    born,
    flown: Math.round(stat.dist ?? 0),
  };
}
