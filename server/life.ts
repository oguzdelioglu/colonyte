// Bir arının bedeni: ısı, enerji, ıslanma, kanat yıpranması, can ve yaş. Uçabilirliği ve hızı bunlar belirler.

import { Act, Mode } from '../shared/actions.ts';
import { BEE_DAY_S, Btn, HEAT, HORNET_RATIO, Kind, LIFE_DAYS } from '../shared/constants.ts';
import { clamp } from '../shared/rng.ts';
import { HIVE } from '../shared/world.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

/** Açlıktan inen canın dibi (yalnız oyuncular). */
export const HUNGER_FLOOR = 15;

export function live(g: Game, e: Ent, dt: number) {
  const b = e.body;
  const S = g.sky;
  if (b.mode === Mode.dead) return;
  if (e.kind === Kind.queen) {
    e.speed = 1;
    e.canFly = false;
    e.hp = Math.min(260, e.hp + dt * 0.5);
    e.energy = Math.max(20, e.energy - dt * 0.08); /* yumurtladıkça acıkır: bakıcılara hep iş kalır */
    return;
  }
  if (e.kind > Kind.hornet) return;
  if (e.hp <= 0) {
    if (!e.holder?.isHornet) e.downT -= dt * (e.holder ? 0.3 : 1);
    if (e.downT <= 0) g.die(e, e.lastBy);
    return;
  } // yaralı: süre işler
  const fly = b.mode === Mode.fly;
  const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
  const dance = b.mode === Mode.dance;
  const fast = fly && e.held(Btn.sprint) && sp > 30;
  const home = e.inside > 0.5;
  const warm = e.has('warm');
  if ((g.tick + e.id) % 10 === 0) e.sheltered = e.inside > 0.35 || g.sheltered(b.x, b.y, b.z);
  if (b.mode === Mode.cell) {
    e.age += dt / BEE_DAY_S;
    return;
  }
  // ---- ıslanma ----
  e.wet = clamp(
    S.wetness > 0.05 && !e.sheltered
      ? e.wet + dt * S.wetness * (fly ? 0.05 : 0.028)
      : e.wet - dt * (home ? 0.06 : 0.024),
  );
  if (b.swim > 0) e.wet = Math.min(1, e.wet + dt * 0.5);
  // ---- ısı ---- (titreme: R ya da soğukken Boşluk)
  const cold = e.heat < HEAT.takeoff;
  const shiver =
    b.mode === Mode.cling || (b.mode === Mode.walk && e.energy > 1 && (e.held(Btn.warm) || (cold && e.held(Btn.up))));
  if (b.mode === Mode.walk) {
    if (shiver) {
      if (e.act === Act.none || e.act === Act.shiver) e.setAct(Act.shiver);
    } else if (e.act === Act.shiver) e.setAct(Act.none);
  }
  const air = home ? g.homeTemp(e) : S.temp;
  let gain = fly ? (home ? 7 : fast ? 24 : 19) : shiver ? 27 : sp > 1 ? (home ? 3 : 6) : home ? 1.5 : 3;
  gain += (warm ? 4 : 0) - (warm ? 6.5 : 9) * e.wet;
  let eq = air + gain;
  if (eq > 40) {
    const wet = e.water > 0.02;
    eq = 40 + (eq - 40) * (wet ? 0.08 : 0.2);
    if (shiver) eq = Math.min(eq, 41);
    if (wet && eq > 41) e.water = Math.max(0, e.water - dt * 0.012);
  }
  if (b.mode !== Mode.cling) e.heat += (eq - e.heat) * (1 - Math.exp(-dt / (shiver ? 13 : fly ? 30 : 46)));
  if (shiver && home && S.temp < 14) {
    g.colony.heatWork += dt * 0.03;
    if (e.client && (g.tick & 31) === 0) {
      g.gain(e, 'nurse', 0.25);
      g.count(e, 'warm', 1);
    }
  } // salkımı ısıtma nöbeti
  // ---- enerji ----
  const load = e.nectar + e.water + e.pollen * 0.5 + e.resin * 0.4 + e.cargo * 0.5 + (e.holding ? 0.8 : 0);
  const k = e.isHornet ? 1.35 : 1;
  e.energy = Math.max(
    0,
    e.energy -
      dt *
        k *
        (e.has('thrift') ? 0.85 : 1) *
        (fly ? (fast ? 0.9 : 0.28) * (1 + 0.22 * load) : shiver ? 0.55 : sp > 1 || dance ? 0.07 : home ? 0.018 : 0.035),
  );
  if (e.energy < 30 && e.nectar > 0 && !home) {
    const q = Math.min(e.nectar, dt * 0.05);
    e.nectar -= q;
    e.energy += q * 70;
  } // yolda acıkınca kursaktan yer
  // ---- bezler: genç arının arı sütü, orta yaşın balmumu ----
  if (home && e.isBee) {
    if (e.energy > 25) e.jelly = Math.min(1, e.jelly + (dt / 90) * (e.age < 12.5 ? 1 : 0.4));
    if (e.energy > 40) e.wax = Math.min(1, e.wax + (dt / 80) * (e.age > 11.5 && e.age < 18.5 ? 2 : 0.6));
  }
  // ---- can ----
  let d = 0;
  if (e.energy <= 0)
    d -= e.owner ? (e.hp > HUNGER_FLOOR ? 0.35 : 0) : 0.7; /* açlık oyuncuyu öldürmez: konup dinlenerek toparlanır */
  if (e.heat > 43.5) d -= (e.heat - 43.5) * 1.6;
  if (e.heat < 9) d -= 0.35;
  const old = Math.max(0, e.age - LIFE_DAYS);
  const cap = 100 - old * 45;
  if (g.time - e.lastHurt > 6) {
    if (home && e.energy > 25) d += e.has('healer') ? 1.6 : 1.1;
    else if (e.energy > 60) d += 0.16;
  }
  if (d > 0 && e.hp >= cap) d = 0;
  e.hp = Math.min(e.hp + d * dt, Math.max(cap, 0) + 0.01);
  if (d < 0) {
    e.cause = e.energy <= 0 ? 'hunger' : e.heat < 9 ? 'cold' : 'heat';
    e.lastBy = null;
  } else if (old > 0 && e.hp < 20) {
    e.cause = 'age';
    e.lastBy = null;
  }
  // ---- yıpranma ve yaş ----
  if (fly) {
    e.wear = Math.min(1, e.wear + (dt * (fast ? 2 : 1) * (e.age < 15 ? 1.3 : 1) * (e.has('wings') ? 0.75 : 1)) / 5900);
    e.travel(dt);
  }
  e.age += dt / BEE_DAY_S;
  e.dust = Math.max(0, e.dust - dt * 0.012);
  if (e.hp <= 0.011 && (d < 0 || old > 0)) {
    e.hp = 0;
    g.fall(e, null);
    return;
  }
  // ---- uçabilirlik ve hız ---- (propolisle daraltılmış girişte eşek arısı sıkışır)
  e.canFly =
    e.energy > 0 && e.wet < 0.8 && e.heat > (fly ? HEAT.sustain : HEAT.takeoff) && e.clingers.size < 5 && e.stun <= 0;
  const z = b.z - HIVE.z;
  const jam =
    e.isHornet && e.inside > 0.2 && z > 26 && z < 64 && Math.abs(b.x - HIVE.x) < 8 ? 1 - 0.8 * g.colony.gate : 1;
  const v =
    (e.has('swift') ? 1.06 : 1) *
    jam *
    (1 - 0.1 * Math.min(load, 2)) *
    (1 - 0.32 * e.wear) *
    (1 - 0.3 * e.wet) *
    (e.energy < 8 ? 0.78 : 1) *
    (e.heat < 20 ? 0.62 : 1) *
    (1 - 0.09 * Math.min(8, e.clingers.size)) *
    (e.stun > 0 ? 0.4 : 1);
  e.dash = !e.bot && e.canFly && e.energy > 4 && !e.holding && !e.holder && e.stun <= 0 ? e.dashCool : 0;
  e.speed = Math.round(clamp(v, 0.15, 1.5) * 160) / 160;
}
void HORNET_RATIO;
