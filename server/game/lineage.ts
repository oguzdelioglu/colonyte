// What players do with their lineage: they look at it, give points to its tree, take them back between two lives, choose a
// look and leaf through the album. And once per second: whether the lineage has reached a new level.
import { Mode } from '../../shared/actions.ts';
import {
  type Branch,
  freePoints,
  GIFT,
  type LineageView,
  type LookPlace,
  type Side,
  sideOf,
} from '../../shared/lineage.ts';
import type { Client } from '../client.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { readToken } from '../keys.ts';
import { applyLineage, dress, grow, growEvenly, levelOf, lineageOf, lineagePoints, takeBack } from '../lineage.ts';
import type { Profile } from '../persist.ts';
import type { ClientMessage } from './messages.ts';
import { lookAround } from './notebook.ts';

/** How long somebody works faster after the last moment beside a bee that carries the others along, in seconds. */
const CHEER_SECONDS = 1.5;

/** The account behind a request: that of the being, or the one whose key the page sends from the start screen. */
const accountBehind = (game: Game, client: Client, token: unknown): string =>
  client.entity?.owner?.id ?? game.store.keys.accountOf(readToken(token) || client.token);

/** The living being of an account on one side. */
const beingOf = (game: Game, id: string, side: Side) =>
  game.entities.find((entity) => entity.owner?.id === id && entity.alive && sideOf(entity.kind) === side);

/** Points can be taken back while no life of this side is going on. A bee that is still in its cell has not begun hers. */
function isBetweenLives(game: Game, id: string, profile: Profile, side: Side): boolean {
  const being = beingOf(game, id, side);
  return being ? being.body.mode === Mode.cell : !profile[side];
}

// ---- requests ----

export function manageLineage(game: Game, client: Client, message: ClientMessage) {
  const id = accountBehind(game, client, message.token);
  const profile = id ? game.profileOf(id) : null;
  if (!profile) return;
  if (change(game, id, profile, message)) {
    for (const entity of game.entities) if (entity.owner?.id === id) applyLineage(entity);
    client.entity?.sendSummary();
    game.store.put(id, profile);
  }
  client.raw({ t: 'lineage', ...describe(game, id, profile) });
}

/** Returns whether something has changed. */
function change(game: Game, id: string, profile: Profile, { do: request, side, branch, place, choice }: ClientMessage) {
  const wanted: Side = side === 'hornet' ? 'hornet' : 'bee';
  switch (request) {
    case 'spend':
      return grow(profile, wanted, branch as Branch);
    case 'spread':
      return growEvenly(profile, wanted);
    case 'reset':
      return isBetweenLives(game, id, profile, wanted) && takeBack(profile, wanted);
    case 'look':
      return dress(profile, place as LookPlace, Number(choice));
    default:
      return false;
  }
}

function describe(game: Game, id: string, profile: Profile): LineageView {
  const { bee, hornet, book, look, tales } = lineageOf(profile);
  return {
    points: lineagePoints(profile),
    level: levelOf(profile),
    trees: { bee: bee ?? {}, hornet: hornet ?? {} },
    open: {
      bee: isBetweenLives(game, id, profile, 'bee'),
      hornet: isBetweenLives(game, id, profile, 'hornet'),
    },
    book: book ?? {},
    look: look ?? {},
    tales,
    lives: profile.meta.lives,
  };
}

/** The finished lives and adventures, or the card of one life. */
export function sendAlbum(game: Game, client: Client, { id: life, token }: ClientMessage) {
  const { album } = game.store;
  const id = accountBehind(game, client, token);
  if (!id) return;
  if (life === undefined) client.raw({ t: 'album', l: album.of(id), pages: game.bonds.pagesOf(id) });
  else client.raw({ t: 'album', id: life, card: album.card(id, Number(life)) });
}

/** Points that wait to be given to the tree of a side. */
export const waitingPoints = (profile: Profile, kind: number) =>
  freePoints(lineageOf(profile)[sideOf(kind)] ?? {}, levelOf(profile), sideOf(kind));

// ---- once per second ----

export function reviewLineage(game: Game, client: Client, entity: Entity) {
  const { owner } = entity;
  if (!owner) return;
  lookAround(game, entity);
  if (entity.hasGift('hive', 1)) cheer(game, entity);
  const { profile } = owner;
  const lineage = lineageOf(profile);
  const level = levelOf(profile);
  const { told } = lineage;
  if (told === level) return;
  lineage.told = level;
  applyLineage(entity);
  entity.sendSummary();
  if (told !== undefined) game.families.noteLineage(entity, told, level);
  if (level > 0) client.event({ t: 'kin', lv: level, from: told ?? -1, free: waitingPoints(profile, entity.kind) });
}

/** The bees next to somebody with this gift work faster. */
function cheer({ entities, time }: Game, entity: Entity) {
  if (entity.inside < 0.5) return;
  const reach = GIFT.company.reach * GIFT.company.reach;
  for (const other of entities) {
    if (other !== entity && other.isBee && other.distanceSquaredTo(entity.body) < reach)
      other.cheeredUntil = time + CHEER_SECONDS;
  }
}
