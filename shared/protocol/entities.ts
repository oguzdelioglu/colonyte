// The other creatures. A snapshot only holds what has changed since the last state the client knows.
import { Mode } from '../actions.ts';
import type { Reader, Writer } from './bytes.ts';

export interface NetEntity {
  id: number;
  /** See `Kind`. */
  kind: number;
  name: string;
  /** Random number (0..255) for the individual look. */
  looksSeed: number;
  /** Position, packed by `posQ`. */
  px: number;
  py: number;
  pz: number;
  /** See `Mode` and `Act`. */
  mode: number;
  act: number;
  actAge: number;
  /** Who carries it: the hornet it clings to, or the holder. 0: nobody. Only sent in the modes `cling` and `held`. */
  carrier: number;
  /** Its place on the hornet, see `placeOnHornet`. */
  seat: number;
  /** Orientation. In flight o0 is the yaw; on a surface it is the angle there, and o1 and o2 are the normal. */
  o0: number;
  o1: number;
  o2: number;
  /** Packed by `packLook`. */
  look: number;
  hp: number;
  /** See `EntFlag`. */
  flags: number;
  /** Level of the lineage of a player, and the chosen look, packed by `packStyle`. */
  kin: number;
  style: number;
}

/** Bits of `NetEntity.flags`. */
export const EntFlag = {
  bot: 1,
  alarm: 2,
  friend: 4,
  carrying: 8,
  /** hornets cannot harm it now: a new player, or a bee on its way home without its player */
  spared: 16,
  hungry: 32,
  cargo: 64,
  /** a robber bee from another colony */
  rival: 128,
} as const;

/** Bits of the byte that says which parts follow. The lowest two bits are the form of the position. */
const Part = { position: 3, orientation: 4, mode: 8, look: 16, status: 32, fresh: 64, kin: 128 } as const;
/** Forms of the position: a difference in one byte per axis, the same in steps of 8, or the full position. */
const Position = { unchanged: 0, near: 1, far: 2, full: 3 } as const;
const FAR_STEP = 8;
const I8_MAX = 127;

const isCarried = (mode: number) => mode === Mode.cling || mode === Mode.held;

function positionForm(dx: number, dy: number, dz: number): number {
  if (!dx && !dy && !dz) return Position.unchanged;
  const largest = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
  if (largest <= I8_MAX) return Position.near;
  return largest <= I8_MAX * FAR_STEP ? Position.far : Position.full;
}

function changedParts(entity: NetEntity, base: NetEntity): number {
  const actionRestarted = entity.act !== 0 && entity.actAge < base.actAge;
  const carrierChanged = isCarried(entity.mode) && (entity.carrier !== base.carrier || entity.seat !== base.seat);
  const modeChanged = entity.mode !== base.mode || entity.act !== base.act || actionRestarted || carrierChanged;
  const orientationChanged = entity.o0 !== base.o0 || entity.o1 !== base.o1 || entity.o2 !== base.o2;
  let parts = 0;
  if (modeChanged) parts |= Part.mode;
  // The mode decides how long the orientation is, so both are sent together.
  if (modeChanged || orientationChanged) parts |= Part.orientation;
  if (entity.look !== base.look) parts |= Part.look;
  if (entity.hp !== base.hp || entity.flags !== base.flags) parts |= Part.status;
  if (entity.kin !== base.kin || entity.style !== base.style) parts |= Part.kin;
  return parts;
}

const ALL_PARTS = Position.full | Part.orientation | Part.mode | Part.look | Part.status | Part.fresh | Part.kin;

/**
 * Writes what has changed.
 * @param base what the client knows, or undefined for a new entity. It is updated to what the client knows afterwards.
 * @returns false if nothing has changed and nothing was written
 */
export function writeEntity(writer: Writer, entity: NetEntity, base: NetEntity | undefined): boolean {
  if (!base) {
    writer.u16(entity.id).u8(ALL_PARTS).u8(entity.kind).u8(entity.looksSeed).str(entity.name);
    writer.u24(entity.px).u24(entity.py).u24(entity.pz);
    writeParts(writer, entity, ALL_PARTS);
    return true;
  }
  const dx = entity.px - base.px;
  const dy = entity.py - base.py;
  const dz = entity.pz - base.pz;
  const form = positionForm(dx, dy, dz);
  const parts = form | changedParts(entity, base);
  if (!parts) return false;

  writer.u16(entity.id).u8(parts);
  if (form === Position.near) writer.i8(dx).i8(dy).i8(dz);
  else if (form === Position.full) writer.u24(entity.px).u24(entity.py).u24(entity.pz);
  if (form === Position.far) {
    // The client only knows the rounded position. The rest of the difference goes into the next message.
    const stepsX = Math.round(dx / FAR_STEP);
    const stepsY = Math.round(dy / FAR_STEP);
    const stepsZ = Math.round(dz / FAR_STEP);
    writer.i8(stepsX).i8(stepsY).i8(stepsZ);
    base.px += stepsX * FAR_STEP;
    base.py += stepsY * FAR_STEP;
    base.pz += stepsZ * FAR_STEP;
  } else {
    base.px = entity.px;
    base.py = entity.py;
    base.pz = entity.pz;
  }
  writeParts(writer, entity, parts);
  base.mode = entity.mode;
  base.act = entity.act;
  base.actAge = entity.actAge;
  base.carrier = entity.carrier;
  base.seat = entity.seat;
  base.o0 = entity.o0;
  base.o1 = entity.o1;
  base.o2 = entity.o2;
  base.look = entity.look;
  base.hp = entity.hp;
  base.flags = entity.flags;
  base.kin = entity.kin;
  base.style = entity.style;
  return true;
}

/** Writes everything that follows the position. */
function writeParts(writer: Writer, entity: NetEntity, parts: number) {
  if (parts & Part.mode) {
    writer.u8(entity.mode).u8(entity.act).u8(entity.actAge);
    if (isCarried(entity.mode)) writer.u16(entity.carrier).u8(entity.seat);
  }
  if (parts & Part.orientation) {
    writer.u8(entity.o0);
    if (entity.mode !== Mode.fly) writer.u8(entity.o1).u8(entity.o2);
  }
  if (parts & Part.look) writer.u32(entity.look);
  if (parts & Part.status) writer.u8(entity.hp).u8(entity.flags);
  if (parts & Part.kin) writer.u8(entity.kin).u16(entity.style);
}

const blankEntity = (id: number): NetEntity => ({
  id,
  kind: 0,
  name: '',
  looksSeed: 0,
  px: 0,
  py: 0,
  pz: 0,
  mode: 0,
  act: 0,
  actAge: 0,
  carrier: 0,
  seat: 0,
  o0: 0,
  o1: 0,
  o2: 0,
  look: 0,
  hp: 0,
  flags: 0,
  kin: 0,
  style: 0,
});

/**
 * Reads one entity and updates it in the table of the client.
 * @returns the entity, or null if the client does not know it; its bytes are read all the same
 */
export function readEntity(reader: Reader, known: Map<number, NetEntity>): NetEntity | null {
  const id = reader.u16();
  const parts = reader.u8();
  let entity = known.get(id);
  if (parts & Part.fresh) {
    entity = blankEntity(id);
    entity.kind = reader.u8();
    entity.looksSeed = reader.u8();
    entity.name = reader.str();
    known.set(id, entity);
  }
  readParts(reader, entity ?? blankEntity(id), parts);
  return entity ?? null;
}

function readParts(reader: Reader, entity: NetEntity, parts: number) {
  readPosition(reader, entity, parts & Part.position);
  if (parts & Part.mode) {
    entity.mode = reader.u8();
    entity.act = reader.u8();
    entity.actAge = reader.u8();
    const carried = isCarried(entity.mode);
    entity.carrier = carried ? reader.u16() : 0;
    entity.seat = carried ? reader.u8() : 0;
  }
  if (parts & Part.orientation) {
    entity.o0 = reader.u8();
    if (entity.mode !== Mode.fly) {
      entity.o1 = reader.u8();
      entity.o2 = reader.u8();
    }
  }
  if (parts & Part.look) entity.look = reader.u32();
  if (parts & Part.status) {
    entity.hp = reader.u8();
    entity.flags = reader.u8();
  }
  if (parts & Part.kin) {
    entity.kin = reader.u8();
    entity.style = reader.u16();
  }
}

function readPosition(reader: Reader, entity: NetEntity, form: number) {
  if (form === Position.near) {
    entity.px += reader.i8();
    entity.py += reader.i8();
    entity.pz += reader.i8();
  } else if (form === Position.far) {
    entity.px += reader.i8() * FAR_STEP;
    entity.py += reader.i8() * FAR_STEP;
    entity.pz += reader.i8() * FAR_STEP;
  } else if (form === Position.full) {
    entity.px = reader.u24();
    entity.py = reader.u24();
    entity.pz = reader.u24();
  }
}
