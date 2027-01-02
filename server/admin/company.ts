// Who plays with whom, for the admin page: the parties, the screens at which two sit, and what somebody does together with
// others right now.
import { createHash } from 'node:crypto';
import type { AdminParty } from '../../shared/admin.ts';
import type { Client } from '../client.ts';
import { type Duty, isShared } from '../duty/types.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

const MARK_LENGTH = 12;

/** A mark for every screen at which more than one sits. The code that the page has sent for it stays here. */
export function markScreens(clients: Iterable<Client>): ReadonlyMap<string, string> {
  const seen = new Set<string>();
  const marks = new Map<string, string>();
  for (const { origin } of clients) {
    const { screen } = origin;
    if (!screen) continue;
    if (seen.has(screen)) marks.set(screen, createHash('sha256').update(screen).digest('hex').slice(0, MARK_LENGTH));
    seen.add(screen);
  }
  return marks;
}

/** The parties of which somebody is here. */
export function describeParties({ parties, owned, time }: Game): AdminParty[] {
  const described = parties.all().map((party) => ({
    id: party.id,
    since: party.since,
    shares: party.members.every(({ account }) => parties.sharesWork(party, account)),
    members: party.members.map(({ account, name, seenAt }) => {
      const entity = owned.get(account);
      return {
        key: account,
        name: entity?.name ?? name,
        away: entity?.client ? 0 : Math.max(1, Math.round(time - seenAt)),
      };
    }),
  }));
  return described.filter(({ members }) => members.some(({ away }) => !away));
}

/** The accounts of those who do the same task together with somebody, or whom somebody accompanies. */
export function companionsOf({ byId, teams }: Game, entity: Entity, duty: Duty): string[] {
  const id = duty.mate ?? duty.with;
  let others: readonly (Entity | undefined)[] = id === undefined ? [] : [byId.get(id)];
  if (isShared(duty)) others = teams.workersWith(entity);
  return others.flatMap((other) => (other?.owner && other !== entity ? [other.owner.id] : []));
}
