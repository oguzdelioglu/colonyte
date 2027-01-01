// The notebook of the meadow: what a player has seen and done for the first time, see shared/notebook.ts. Seeing is checked
// once per second, deeds make their entry where they happen.
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import {
  CREATURES,
  entryOf,
  entryPoints,
  type MomentName,
  type PageName,
  SIGHT,
  SIGHT_OF_LARGE,
} from '../../shared/notebook.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { enter } from '../lineage.ts';

const KNOWN_CREATURES: ReadonlySet<number> = new Set(CREATURES);
const LARGE: ReadonlySet<number> = new Set([Kind.frog, Kind.bird]);

/** The moments that a counter of the life stands for. */
const MOMENT_OF: Readonly<Record<string, MomentName>> = {
  exit: 'flight',
  dance: 'dance',
  queen: 'queen',
  rescue: 'rescue',
  ball: 'ball',
  riposte: 'riposte',
  escape: 'escape',
  grapple: 'wrestle',
  prey: 'prey',
  nestfood: 'nestfood',
  loot: 'loot',
};

/** Makes the entry when it is the first time. */
export function note({ owner, client }: Entity, page: PageName, subject: number | string) {
  if (!owner) return;
  const entry = entryOf(page, subject);
  const points = entryPoints(entry);
  if (!points || !enter(owner.profile, entry)) return;
  client?.event({ t: 'note', k: entry, pts: points });
}

/** A counter of the life has grown. */
export function noteDeed(entity: Entity, counter: string) {
  const moment = MOMENT_OF[counter];
  if (moment) note(entity, 'moment', moment);
}

/** Once per second: where the player is, in which season it flies, and who is near. */
export function lookAround(game: Game, entity: Entity) {
  const { body } = entity;
  if (!entity.isOnFeet || body.mode === Mode.cell) return;
  note(entity, 'zone', game.world.zone(body.x, body.z));
  const isFlyingOutside = body.mode === Mode.fly && entity.inside < 0.3;
  if (isFlyingOutside) note(entity, 'season', Math.floor(game.sky.calendar.season) % 4);
  const isInside = entity.inside > 0.5;
  for (const other of game.entities) {
    if (!KNOWN_CREATURES.has(other.kind) || !other.alive || other.inside > 0.5 !== isInside) continue;
    const sight = LARGE.has(other.kind) ? SIGHT_OF_LARGE : SIGHT;
    if (other.distanceSquaredTo(body) < sight * sight) note(entity, 'creature', other.kind);
  }
}
