// The clock of a race. The best flight of each course stays in the profile with its way, so that the player can race
// against it: the only rival is the own record.
import { TICK } from '../../shared/constants.ts';
import { GHOST_RATE, type PackedPath, PathRecorder } from '../../shared/ghost.ts';
import type { Entity } from '../entity.ts';
import { note } from '../game/notebook.ts';
import type { Game } from '../game.ts';
import type { Duty } from './types.ts';

/** The best flight through a course. Stored in the profile: the names of the fields must not change. */
export interface RaceRecord {
  ms: number;
  /** time at every ring after the first, ms */
  splits: number[];
  path: PackedPath;
}

/** A race that is going on. */
export interface RaceRun {
  duty: Duty;
  startedAt: number;
  splits: number[];
  path: PathRecorder;
}

const TICKS_PER_PLACE = TICK / GHOST_RATE;
const NEW_BEST_XP = 3;

const recordOf = (entity: Entity, course: number): RaceRecord | undefined => entity.owner?.profile.meta.races?.[course];

const millisecondsSince = (game: Game, tick: number) => Math.round(((game.tick - tick) * 1000) / TICK);

/** Tells the player once per race what there is to beat. */
export function tellRecord(entity: Entity, duty: Duty) {
  if (duty.k !== 'race' || entity.toldRace === duty || !entity.client) return;
  entity.toldRace = duty;
  const record = recordOf(entity, duty.course ?? 0);
  entity.client.event({ t: 'ghost', ms: record?.ms ?? 0, path: record?.path ?? [] });
}

/** In every tick of a race: remembers the way. */
export function recordFlight(game: Game, entity: Entity, duty: Duty) {
  const { race } = entity;
  if (race?.duty !== duty || (game.tick - race.startedAt) % TICKS_PER_PLACE !== 0) return;
  const { x, y, z } = entity.body;
  race.path.add(x, y, z);
}

/** The player is in the ring with this number, counted from 0. The clock starts at the first one. */
export function passRing(game: Game, entity: Entity, duty: Duty, ring: number) {
  if (ring === 0) {
    entity.race = { duty, startedAt: game.tick, splits: [], path: new PathRecorder() };
    recordFlight(game, entity, duty);
    return;
  }
  const { race } = entity;
  if (race?.duty !== duty) return;
  const ms = millisecondsSince(game, race.startedAt);
  race.splits.push(ms);
  const record = recordOf(entity, duty.course ?? 0);
  if (ring < duty.goal - 1) {
    const before = record?.splits[ring - 1];
    if (before) entity.client?.event({ t: 'split', d: ms - before });
    return;
  }
  finishRace(game, entity, race, ms, record);
}

function finishRace(game: Game, entity: Entity, race: RaceRun, ms: number, record: RaceRecord | undefined) {
  const { x, y, z } = entity.body;
  race.path.add(x, y, z);
  entity.race = null;
  entity.client?.event({ t: 'raced', ms, best: record?.ms ?? 0 });
  note(entity, 'moment', 'race');
  if (record && record.ms <= ms) return;
  if (record) game.gain(entity, 'forager', NEW_BEST_XP);
  if (!entity.owner) return;
  const { meta } = entity.owner.profile;
  meta.races = { ...meta.races, [race.duty.course ?? 0]: { ms, splits: race.splits, path: race.path.packed } };
}
