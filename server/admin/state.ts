// Everything the admin page shows about this moment.
import type { AdminDot, AdminPerson, AdminState } from '../../shared/admin.ts';
import { Kind } from '../../shared/constants.ts';
import type { Client } from '../client.ts';
import { roomForMore } from '../game/places.ts';
import type { Game } from '../game.ts';
import { plainAddress } from '../guard.ts';
import { pointsOf, talliesOf } from '../ranking.ts';

const BYTES_PER_MB = 1048576;
const NETWORK_KEY_LENGTH = 12;

function describePerson(game: Game, client: Client): AdminPerson {
  const { entity } = client;
  const profile = entity?.owner?.profile;
  return {
    id: client.id,
    state: describeState(client),
    key: client.account?.key ?? '',
    name: entity?.name ?? client.account?.name ?? '',
    kind: entity?.kind ?? -1,
    age: entity?.age ?? 0,
    hp: entity ? Math.round((entity.hp / entity.maxHp) * 100) : 0,
    energy: Math.round(entity?.energy ?? 0),
    heat: Math.round(entity?.heat ?? 0),
    x: Math.round(entity?.body.x ?? 0),
    z: Math.round(entity?.body.z ?? 0),
    inside: !!entity && entity.inside > 0.5,
    mode: entity?.body.mode ?? 0,
    task: describeTask(client),
    lives: profile?.meta.lives ?? 0,
    points: profile ? pointsOf(talliesOf(profile).all) : 0,
    idle: entity ? Math.max(0, Math.round(game.time - client.activeAt)) : 0,
    ping: Math.round(client.rtt),
    since: client.connectedAt,
    lang: client.lang,
    country: client.origin.country,
    device: client.origin.device,
    ip: plainAddress(client.ip),
    networkKey: game.moderation.codeOf(client.ip).slice(0, NETWORK_KEY_LENGTH),
  };
}

function describeTask({ entity }: Client): AdminPerson['task'] {
  if (!entity?.alive || !entity.duty) return null;
  const { k, step, zone, n, goal } = entity.duty;
  return { k, step, zone, n: Math.floor(n), goal };
}

function describeState({ entity }: Client): AdminPerson['state'] {
  if (!entity) return 'menu';
  return entity.alive ? 'playing' : 'card';
}

export function describeNow(game: Game): AdminState {
  const dots: AdminDot[] = [];
  let bees = 0;
  let hornets = 0;
  for (const entity of game.entities) {
    const { kind, alive, client, isRival, body } = entity;
    if (client || !alive || isRival || kind > Kind.queen) continue;
    if (kind === Kind.bee) bees++;
    if (kind === Kind.hornet) hornets++;
    dots.push([kind, Math.round(body.x), Math.round(body.z), entity.inside > 0.5 ? 1 : 0, entity.name ? 1 : 0]);
  }
  const { tickAvg, tickP99, calendar, colony } = game.stats();
  return {
    now: Date.now(),
    people: [...game.clients].map((client) => describePerson(game, client)),
    dots,
    bots: { bees, hornets, settings: game.bots },
    server: {
      tickAverage: tickAvg,
      tickSlow: tickP99,
      memory: Math.round(process.memoryUsage().rss / BYTES_PER_MB),
      uptime: Math.round(process.uptime()),
      season: calendar.season,
      day: calendar.day,
      weather: game.sky.name,
      honey: colony.honey,
      room: roomForMore(game),
      accounts: game.store.accounts.count(),
    },
  };
}
