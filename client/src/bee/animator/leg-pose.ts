// Angles of a leg that does not follow the ground: hanging in flight, reaching out, rubbing, drawn in or raised.
import { qEuler, qMul } from '../../engine/math.ts';
import { Ch } from './channels.ts';
import { wobble } from './moment.ts';
import type { Posture } from './posture.ts';

type PerPair = readonly [front: number, middle: number, hind: number];

/** Strength of the swinging by the airflow. */
const TRAIL: PerPair = [1.15, 1.0, 0.85];
const REACH_COXA: PerPair = [0.95, 0.42, 0.1];
const REACH_TIBIA: PerPair = [0.7, 0.25, 0.1];
const TUCK_FEMUR: PerPair = [0.3, 0.16, 0.1];
const TUCK_TIBIA: PerPair = [0.85, 0.42, 0.22];
const TUCK_BASITARSUS: PerPair = [0.5, 0.3, 0.2];
const CLASP_COXA: PerPair = [-0.35, -0.2, -0.75];
const CLASP_FEMUR: PerPair = [0.24, 0.24, -0.35];
const CLASP_BEND: PerPair = [1, 0.9, 0.35];
const CURL_COXA: PerPair = [0.1, -0.1, -0.5];
const CURL_FEMUR: PerPair = [0.6, 0.4, -0.2];
const CURL_TIBIA: PerPair = [1.3, 1.2, 1.5];

/** Angles of the joints, relative to the leg at rest. The object is reused for all legs. */
export class LegAngles {
  private coxaSideways = 0;
  private coxa = 0;
  private femur = 0;
  private tibia = 0;
  private basitarsus = 0;
  private tarsus = 0;

  /** trail, drift: how far the airflow pushes the legs back and to the side */
  set(leg: number, time: number, p: Posture, c: Float32Array, trail: number, drift: number) {
    const side = leg < 3 ? 1 : -1;
    this.hang(leg, side, time, p.flail, c, trail, drift);
    if (p.rub) this.addRubbing(leg, side, time, p.rub);
    if (p.curl) this.addCurl(leg, side, p.curl);
    if (p.clasp) this.addClasp(leg, side, time, p.clasp);
    if (p.raiseFront && leg % 3 === 0) this.addThreat(leg, time);
  }

  private hang(leg: number, side: number, time: number, flail: number, c: Float32Array, trail: number, drift: number) {
    const pair = leg % 3;
    const reach = c[Ch.reach]!;
    const tuck = c[Ch.tuck]!;
    const kick = (joint: number) => flail * wobble(time * 5.5, leg * 3 + joint);
    const back = trail + 0.04 * wobble(time * 1.3, leg);
    const sideways = -side * (0.05 * wobble(time * 1.1, leg + 9)) + drift;
    this.coxa = back * TRAIL[pair]! - reach * REACH_COXA[pair]! + kick(0) * 0.9;
    this.coxaSideways = sideways - side * (reach * 0.35 + flail * 0.3 * kick(4));
    this.femur = tuck * TUCK_FEMUR[pair]! + kick(1) * 0.7;
    this.tibia = tuck * TUCK_TIBIA[pair]! - reach * REACH_TIBIA[pair]! + kick(2) * 0.8;
    this.basitarsus = tuck * TUCK_BASITARSUS[pair]! + reach * -0.25;
    this.tarsus = tuck * 0.2;
  }

  /** The legs pass the pollen backwards and press it into the baskets. */
  private addRubbing(leg: number, side: number, time: number, rub: number) {
    const stroke = rub * Math.sin(time * 16 + (side > 0 ? 0 : Math.PI));
    const pair = leg % 3;
    if (pair === 2) {
      this.coxaSideways += side * 0.32 * rub;
      this.coxa += stroke * 0.24;
      this.tibia += stroke * 0.2;
    } else if (pair === 1) {
      this.coxa += 0.5 * rub + stroke * 0.3;
      this.coxaSideways += side * 0.12;
    } else {
      this.coxa += -0.35 * rub + 0.4 * stroke;
      this.tibia += 0.6 * rub + 0.3 * stroke;
    }
  }

  private addCurl(leg: number, side: number, curl: number) {
    const pair = leg % 3;
    this.coxa += curl * CURL_COXA[pair]!;
    this.femur += curl * CURL_FEMUR[pair]!;
    this.tibia += curl * CURL_TIBIA[pair]!;
    this.basitarsus += curl * 1.2;
    this.tarsus += curl * 0.9;
    this.coxaSideways += side * 0.35 * curl;
  }

  /** The legs close around the opponent and shift their grip, one after the other. */
  private addClasp(leg: number, side: number, time: number, clasp: number) {
    const pair = leg % 3;
    const grip = 0.5 + 0.5 * wobble(time * 4.2, leg * 5 + 1);
    this.coxa += clasp * (CLASP_COXA[pair]! + 0.3 * wobble(time * 3.7, leg * 3));
    this.coxaSideways += side * clasp * (0.12 - 0.42 * (1 - grip));
    const bend = clasp * CLASP_BEND[pair]!;
    this.femur += clasp * CLASP_FEMUR[pair]! * grip;
    this.tibia += bend * (0.35 + 0.6 * grip);
    this.basitarsus += bend * 0.55;
    this.tarsus += bend * 0.6;
  }

  private addThreat(leg: number, time: number) {
    this.coxa -= 0.95;
    this.tibia -= 0.55 + 0.12 * Math.sin(time * 6 + leg);
    this.basitarsus -= 0.2;
  }

  /** Writes the rotations of the five joints in body space, four numbers each. */
  write(out: Float32Array) {
    let rotation = qEuler(this.coxaSideways, 0, this.coxa);
    out.set(rotation, 0);
    rotation = qMul(rotation, qEuler(0, 0, this.femur));
    out.set(rotation, 4);
    rotation = qMul(rotation, qEuler(0, 0, this.tibia));
    out.set(rotation, 8);
    rotation = qMul(rotation, qEuler(0, 0, this.basitarsus));
    out.set(rotation, 12);
    rotation = qMul(rotation, qEuler(0, 0, this.tarsus));
    out.set(rotation, 16);
  }
}
