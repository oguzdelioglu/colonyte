// Everything the admin page shows about this moment.
import type { AdminDot, AdminPerson, AdminState } from '../../shared/admin.ts';
import { Kind } from '../../shared/constants.ts';
import type { Client } from '../client.ts';
import { roomForMore } from '../game/places.ts';
import type { Game } from '../game.ts';
import { networkOf } from '../guard.ts';
import { hashOf } from '../persist.ts';
import { pointsOf, talliesOf } from '../ranking.ts';

const BYTES_PER_MB = 1048576;
const NETWORK_KEY_LENGTH = 12;

/** Only the first half of an address. */
function maskedNetwork(address: string): string {
  const network = networkOf(address);
  const separator = network.includes(':') ? ':' : '.';
  return `${network.split(separator).slice(0, 2).join(separator)}${separator}…`;
}

function describePerson(game: Game, client: Client): AdminPerson {
  const { entity } = client;
  const profile = entity?.owner?.profile;
  return {
    id: client.id,
    state: describeState(client),
    key: entity?.owner ? hashOf(entity.owner.token) : '',
    name: entity?.name ?? '',
    kind: entity?.kind ?? -1,
    age: entity?.age ?? 0,
    hp: entity ? Math.round((entity.hp / entity.maxHp) * 100) : 0,
    energy: Math.round(entity?.energy ?? 0),
    x: Math.round(entity?.body.x ?? 0),
    z: Math.round(entity?.body.z ?? 0),
    inside: !!entity && entity.inside > 0.5,
    mode: entity?.body.mode ?? 0,
    lives: profile?.meta.lives ?? 0,
    points: profile ? pointsOf(talliesOf(profile).all) : 0,
    idle: entity ? Math.max(0, Math.round(game.time - client.activeAt)) : 0,
    ping: Math.round(client.rtt),
    since: client.connectedAt,
    lang: client.lang,
    country: client.origin.country,
    device: client.origin.device,
    network: maskedNetwork(client.ip),
    networkKey: game.moderation.codeOf(client.ip).slice(0, NETWORK_KEY_LENGTH),
  };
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
      accounts: game.store.countPlayers(),
    },
  };
}
