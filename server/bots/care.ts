// Bots that look after players: feeding the newborn and rescuing the injured.
import { Hint, Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { Surface } from '../../shared/world.ts';
import { isSwimming } from '../acts/company.ts';
import type { Entity } from '../entity.ts';
import type { Brain } from './brain.ts';
import { combFace } from './pilot.ts';

/** Mouth to mouth two bees are this far apart, in cm. Closer than that the nurse steps back. */
const TOO_CLOSE = 0.8;

/** A helper stands this far from the injured bee, in cm, and takes the last steps at this pace. */
const BESIDE = 1.7;
const LAST_STEPS = 0.35;
/** Nearer than this a helper in the water swims to the injured bee, in cm. */
const SWIM_DISTANCE = 12;

/** Whether both stand on the same side of the same comb. */
export const isOnSameFace = ({ body: a }: Entity, { body: b }: Entity) =>
  a.tag === Surface.comb && b.tag === Surface.comb && a.nx * b.nx >= 0.5 && Math.abs(a.x - b.x) < 4;

/** Walks to a newborn player and stays next to them. False once they are fed: the bot goes back to work. */
export function visitNewborn(brain: Brain, newborn: Entity): boolean {
  if (!canVisit(brain.entity, newborn)) return false;
  const { body, input } = brain.entity;
  const y = newborn.body.y - body.y;
  const z = newborn.body.z - body.z;
  input.btn = 0;
  input.wx = 0;
  if (newborn.body.mode === Mode.cell) {
    waitBesideCell(brain.entity, y, z);
    return true;
  }
  const distance = Math.hypot(y, z) || 1;
  let pace = 0.12;
  if (distance > 2.1) pace = Math.min(1, (distance - 1.6) * 0.5);
  else if (distance < TOO_CLOSE) pace = -0.3;
  input.wy = (y / distance) * pace;
  input.wz = (z / distance) * pace;
  return true;
}

function canVisit(bee: Entity, newborn: Entity): boolean {
  const { body } = bee;
  if (newborn.gone || !newborn.client || !newborn.isOnFeet || newborn.energy > 88) return false;
  if (body.tag !== Surface.comb || body.mode !== Mode.walk || newborn.inside < 0.5) return false;
  if (newborn.body.mode === Mode.cell) return true;
  return isOnSameFace(newborn, bee);
}

/** Waits next to the cell until the young bee hatches, without covering its face; (y, z) points to the cell. */
function waitBesideCell(bee: Entity, y: number, z: number) {
  const { body, input } = bee;
  const cellDistance = Math.hypot(y, z) || 1;
  const sideY = y - 3.1;
  const sideZ = z + 1.1;
  const sideDistance = Math.hypot(sideY, sideZ);
  if (sideDistance > 0.9) {
    const pace = Math.min(1, sideDistance * 0.4);
    input.wy = (sideY / sideDistance) * pace;
    input.wz = (sideZ / sideDistance) * pace;
    return;
  }
  const facing = (body.hy * y + body.hz * z) / cellDistance;
  const turn = facing > 0.93 ? 0 : 0.1;
  input.wy = (y / cellDistance) * turn;
  input.wz = (z / cellDistance) * turn;
}

/** Lands next to the injured bee and feeds it mouth to mouth. False if that is done or cannot be done. */
export function giveFirstAid(brain: Brain, patient: Entity): boolean {
  const { entity: bee } = brain;
  const { body, input } = bee;
  const place = patient.body;
  if (patient.gone || !patient.alive || patient.hp > 0 || patient.holder || bee.hp < 25 || bee.energy < 8) return false;
  const x = place.x - body.x;
  const y = place.y - body.y;
  const z = place.z - body.z;
  const distance = Math.hypot(x, y, z) || 1;
  if (isSwimming(bee) && distance < SWIM_DISTANCE) {
    swimToPatient(brain, patient, x, z);
    return true;
  }
  const face = patient.inside > 0.5 ? combFace(place) : -1;
  if (face >= 0 && face !== brain.face) {
    brain.landOnComb(face, place.y, place.z);
    return true;
  }
  if (body.mode !== Mode.walk) {
    if (patient.inside > 0.5) return false;
    if (brain.leaveHive()) flyToPatient(brain, patient, distance);
    return true;
  }
  brain.stop();
  if (canRescue(bee, patient)) {
    feed(bee, x / distance, y / distance, z / distance, distance);
    return true;
  }
  if (face >= 0 || (patient.inside < 0.5 && distance < 7 && brain.stuckTime < 1.2)) {
    input.wx = x / distance;
    input.wy = y / distance;
    input.wz = z / distance;
    return true;
  }
  if (patient.inside > 0.5) return false;
  brain.rise();
  return true;
}

const canRescue = (bee: Entity, patient: Entity) => bee.hint === Hint.rescue && bee.hintTarget === patient.id;

/** Feeds, and meanwhile comes close with a few steps. (x, y, z) is the direction to the patient. */
function feed({ input }: Entity, x: number, y: number, z: number, distance: number) {
  input.btn = Button.use;
  if (distance < BESIDE) return;
  input.wx = x * LAST_STEPS;
  input.wy = y * LAST_STEPS;
  input.wz = z * LAST_STEPS;
}

function swimToPatient(brain: Brain, patient: Entity, x: number, z: number) {
  const { entity: bee } = brain;
  const { input } = bee;
  const distance = Math.hypot(x, z) || 1;
  brain.stop();
  if (canRescue(bee, patient)) input.btn = Button.use;
  if (distance < BESIDE) return;
  input.wx = x / distance;
  input.wz = z / distance;
}

function flyToPatient(brain: Brain, patient: Entity, distance: number) {
  const { entity: bee } = brain;
  const { x, y, z } = patient.body;
  const remaining = brain.fly(x, y + (distance > 9 ? 5 : 1), z, 1, distance > 40, 9);
  if (remaining > 45 && bee.energy > 30) bee.input.btn = Button.sprint;
  else bee.input.btn = distance < 4.5 ? Button.use : 0;
}
