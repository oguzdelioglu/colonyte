// Where a blow lands. Plates protect the insects: a sting gets through between them only from behind, and an opponent that
// faces the attacker parries with jaws and legs.
import type { Entity } from '../entity.ts';

/** Cosine between the heading of the victim and the direction to the attacker. */
const BEHIND = -0.3;
const FACING = 0.6;
const STING_FROM_BEHIND = 1.5;
const BITE_FROM_BEHIND = 1.25;
const PARRIED = 0.75;

export interface Blow {
  /** factor on the damage */
  factor: number;
  /** it went in between the plates */
  isSoft: boolean;
}

export function placeOfBlow(attacker: Entity, victim: Entity): Blow {
  const { body } = victim;
  const x = attacker.body.x - body.x;
  const y = attacker.body.y - body.y;
  const z = attacker.body.z - body.z;
  const distance = Math.hypot(x, y, z) || 1;
  const facing = (x * body.hx + y * body.hy + z * body.hz) / distance;
  // whoever is stunned or busy with prey cannot parry, and shows the attacker every side
  const isOpen = victim.stun > 0 || victim.holding !== null;
  if (facing < BEHIND || isOpen) {
    return { factor: attacker.isHornet ? BITE_FROM_BEHIND : STING_FROM_BEHIND, isSoft: true };
  }
  const canParry = victim.isHornet || victim.isBee || victim.isRival;
  return { factor: canParry && facing > FACING && !attacker.isHornet ? PARRIED : 1, isSoft: false };
}
