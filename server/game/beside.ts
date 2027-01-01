// Two people who play together. Whoever opens the link of a friend begins near this friend, and whoever takes the other half
// of a shared screen starts right beside the one who is already there. Both are in one party from then on.
import { Mode } from '../../shared/actions.ts';
import { cellColumn, cellRow, cellSide } from '../../shared/comb.ts';
import { clamp } from '../../shared/rng.ts';
import { CELLS_PER_SIDE, COMB, Hit, Surface } from '../../shared/world.ts';
import type { Client } from '../client.ts';
import { hasFinishedLessons } from '../duty.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { networkOf } from '../guard.ts';
import type { ClientMessage } from './messages.ts';
import { standOnCell } from './placement.ts';

/** With whom somebody wants to play. */
export interface Company {
  host: Entity;
  /** at the other half of the same screen */
  isAtScreen: boolean;
}

/** In the air: how far from the host, how much room there has to be (cm), and how many directions are tried. */
const DISTANCE = 7;
const ROOM = 1.5;
const DIRECTIONS = 10;
/** On the comb: so many cells to the side, and away from the edge. */
const CELLS_APART = 4;
const EDGE = 4;
/** cm */
const IN_SIGHT = 30;

const spot = new Hit();

/** Whether two players are in the same home, as far as the server can tell. */
export const isSameHome = (one: Client, other: Client) => networkOf(one.ip) === networkOf(other.ip);

/**
 * Finds the one whose code the page has sent. `beside` only works within a network, because it stands for two people in
 * one room, and the same goes for children: nobody else can take them along.
 */
export function findCompany(
  game: Game,
  client: Client,
  message: ClientMessage,
  kind: number,
  isChild: boolean,
): Company | null {
  const isAtScreen = !!message.beside;
  const code = String(message.beside || message.with || '');
  if (!code) return null;
  for (const other of game.clients) {
    const host = other.entity;
    if (other === client || host?.owner?.profile.meta.inv !== code || host.kind !== kind) continue;
    const isAllowed = isSameHome(other, client) || !(isAtScreen || isChild || host.isChild);
    return isAllowed ? { host, isAtScreen } : null;
  }
  return null;
}

/** Puts somebody who knows the way home next to the host, if there is a good place. */
export function placeBeside(game: Game, entity: Entity, host: Entity) {
  const { mode, tag } = host.body;
  if (!host.alive || host.isInTrouble || mode === Mode.cell || !hasFinishedLessons(entity)) return;
  if (host.inside < 0.5) hoverBeside(game, entity, host);
  // elsewhere in the hive, and in the nest, the two are close to each other anyway
  else if (host.isBee && tag === Surface.comb && mode !== Mode.fly) standOnSameComb(game, entity, host);
}

/** When the two see each other at once, both are told who it is. */
export function introduce(guest: Entity, host: Entity) {
  if (guest.distanceSquaredTo(host.body) > IN_SIGHT * IN_SIGHT) return;
  guest.client?.event({ t: 'friend', id: host.id, by: host.name });
  host.client?.event({ t: 'friend', id: guest.id, by: guest.name });
}

function standOnSameComb({ world }: Game, entity: Entity, { body }: Entity) {
  const cell = world.nearestCell(body.ref, body.nx, body.y, body.z);
  if (cell < 0) return;
  const row = clamp(cellRow(cell), EDGE, COMB.rows - 1 - EDGE);
  const isInFront = cellColumn(cell) > COMB.cols / 2;
  const column = clamp(cellColumn(cell) + (isInFront ? -CELLS_APART : CELLS_APART), EDGE, COMB.cols - 1 - EDGE);
  standOnCell(entity, world.cell(cellSide(cell) * CELLS_PER_SIDE + row * COMB.cols + column));
}

/** Tries the directions around the host, a little above it, until one is free and nothing stands between the two. */
function hoverBeside({ world }: Game, entity: Entity, { body }: Entity) {
  const { x, y, z } = body;
  const ahead = Math.atan2(body.hz, body.hx);
  const view = { hx: Math.cos(ahead), hy: 0, hz: Math.sin(ahead) };
  for (let i = 0; i < DIRECTIONS; i++) {
    // right beside the host, then further and further around it
    const turn = Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * ((2 * Math.PI) / DIRECTIONS);
    const dx = Math.cos(ahead + turn);
    const dz = Math.sin(ahead + turn);
    const place = { x: x + dx * DISTANCE, y: y + ROOM, z: z + dz * DISTANCE };
    if (world.nearest(place.x, place.y, place.z, spot).d < ROOM) continue;
    if (world.march(place.x, place.y, place.z, -dx, 0, -dz, DISTANCE, 0.1) < DISTANCE) continue;
    Object.assign(entity.body, place, view, { mode: Mode.fly, vx: 0, vy: 0, vz: 0, nx: 0, ny: 1, nz: 0, air: 1 });
    entity.inside = 0;
    return;
  }
}
