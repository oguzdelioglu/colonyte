// The camera that follows the bee. Where to look is always up to the player; the camera only chooses its own place.
//  - It never turns against the player. When the player looks away from the surface under the bee, there is no place
//    behind the bee: the camera then glides to the eyes of the bee instead of pushing the view back.
//  - It turns by itself only while the player leaves the view alone, slowly, and only when the bee walks: around a
//    corner or a trunk, and until the bee is in the picture again. The turn is written to the input itself, so the
//    forward key never leads anywhere else than the picture shows.
//  - In a cell and on the upright walls of the hive the view has a limit: behind the bee there is only wax. It is a firm
//    stop at the edge of the picture and does not spring back.
//  - When something is in the way behind the bee, the camera first slips to the side or upwards, then it comes closer.
//    When there is no room at all it looks through the eyes of the bee.
//  - On a flower it does not follow the tilt of single petals: the picture stays calm while the bee walks around the edge.
//  - All transitions (landing, take-off, turning a corner, leaving a cell) are continuous and do not depend on the
//    frame rate.

import { Mode } from '../../../shared/actions.ts';
import { combMiddle, hatchDepth, hatchFacing } from '../../../shared/hatching.ts';
import type { Body } from '../../../shared/move.ts';
import { COMB, Hit, Surface, type World } from '../../../shared/world.ts';
import { clamp, damp, lerp, smooth, V3, wrapPi } from '../engine/math.ts';
import { Camera } from '../engine/pipeline.ts';
import { CameraBoom, freeDistance } from './camera-boom.ts';
import { PunchSpring } from './camera-punch.ts';
import { Shot } from './camera-shot.ts';

export interface Look {
  yaw: number;
  pitch: number;
}

/** Sizes in this file are for a body of this scale and grow with it. */
const REFERENCE_SCALE = 0.4;
/** Factor for the distance: the camera opens up while the bee is held, wrestles, is in a ball, dancing or dead. */
const MODE_DISTANCE: Record<number, number> = {
  [Mode.held]: 1.4,
  [Mode.dead]: 1.4,
  [Mode.cling]: 1.45,
  [Mode.grapple]: 1.25,
  [Mode.dance]: 1.5,
};
const MIN_CLEARANCE = 0.25;
/** While a bee leaves its cell the camera looks at the opening, and follows once the body is further out than this. */
const OPENING_DISTANCE = 0.34;
/** Lowest elevation of the camera above a surface, above an upright wall of the hive, and above a cell. */
const LOWEST_VIEW = { surface: 0.06, wall: 0.34, cell: 0.62 } as const;
/** Below this frame time speeds cannot be measured. */
const MIN_FRAME_SECONDS = 1e-5;
const MAX_TURN_RATE = 6;
/** The camera turns by itself at most this fast (rad/s). */
const MAX_OWN_TURN = 1.3;
/** Between these speeds of the player's own turning the camera stops turning by itself (rad/s). */
const PLAYER_TURNS = [0.08, 0.4] as const;
/** From the limit of the picture on, the camera reaches the eyes of the bee within this angle. */
const EYE_VIEW_ANGLE = 1.1;
const UP = new V3(0, 1, 0);

const hit = new Hit();

export class ChaseCam {
  cam = new Camera();
  /** Strength of the shaking (0..2), fades away. */
  shake = 0;
  // ---- settings of the player ----
  /** Factors for distance and field of view. */
  reach = 1;
  wide = 1;
  /** Height and shift to the side, -1..1. */
  high = 0;
  aside = 0;
  /** Softness of following, 0..1. */
  soft = 0.5;
  /** Widening at high speed, banking in turns and strength of blows. 0 switches them off. */
  rush = 1;
  bank = 1;
  force = 1;
  /** The camera is inside the body: the own bee is not drawn. */
  hide = false;

  private readonly shot = new Shot();
  private readonly boom = new CameraBoom(this.shot, this.cam.fwd);
  private isFirst = true;
  private time = 0;
  private readonly lastPosition = new V3();
  private readonly lag = new V3();
  /** Smoothed normal of the surface under the bee. */
  private readonly normal = new V3(0, 1, 0);
  /** Smoothed speed at which the player turns the view (rad/s). */
  private playerTurning = 0;
  /** What the player has turned in this frame (rad). */
  private playerYaw = 0;
  private playerPitch = 0;
  /** Turn of the surface that the view has not followed yet. */
  private owedTurn = 0;
  private lastNormalYaw = 0;
  private lastSteepness = 0;
  private walking = 0;
  private inCell = 0;
  private modeDistance = 1;
  private zoom = 1;
  private fov = 1;
  /** 1: looks through the eyes of the bee. */
  private eyeView = 0;
  /** 0..1: how far the player looks away from the surface under the bee. */
  lookingAway = 0;
  /** Just landed: until the player looks around, the view may turn to the bee even though it stands still. */
  private isSettling = false;
  /** 0: the bee is sharp, 1: the distance is. */
  private farFocus = 0;
  private roll = 0;
  private lastYaw = 0;
  private lastPitch = 0;
  /** Extra downward tilt while walking on the ground, to see over the grass. */
  private grassTilt = 0;
  private readonly lastDirection = new V3(0, 0, 1);
  private readonly punchSpring = new PunchSpring();
  // scratch
  private readonly targetNormal = new V3();
  private readonly scratch = new V3();

  /** A blow: throws the picture to the side and upwards, z pushes it forwards. A spring brings it back. */
  punch(x: number, y: number, z = 0) {
    this.punchSpring.push(x, y, z, this.force);
  }

  /** The next frame starts at a new place (birth, jump). */
  snap() {
    this.isFirst = true;
  }

  update(body: Body, look: Look, dt: number, world: World, scale: number, inside: number, aspect: number) {
    this.time += dt;
    this.readBody(body, dt, scale, inside, aspect);
    this.findTargetNormal(body);
    if (this.shot.isFresh) this.restart(look);
    this.follow(body);
    this.watchPlayer(look);
    this.turnWithSurface(body, look);
    this.limitView(body, look);
    this.choosePlace(body);
    this.placePivot(world);
    this.setShoulder();
    this.boom.update(body, world);
    this.lastDirection.copy(this.shot.direction);
    this.placeCamera(world);
    this.setLens();
    this.bankInTurns(body, look);
    this.applyPunch(dt);
    this.applyShake(dt);
  }

  // ---- the bee ----

  private readBody(body: Body, dt: number, scale: number, inside: number, aspect: number) {
    const { shot } = this;
    const { mode } = body;
    shot.dt = dt;
    shot.size = scale / REFERENCE_SCALE;
    shot.speed = Math.hypot(body.vx, body.vy, body.vz);
    shot.inside = inside;
    shot.aspect = aspect;
    shot.tallness = Math.max(0, 1 - aspect);
    shot.isFlying = mode === Mode.fly || mode === Mode.held || mode === Mode.cling || mode === Mode.grapple;
    shot.isInCell = mode === Mode.cell;
    shot.isLying = mode === Mode.dead || mode === Mode.down;
    shot.isOnFlower = !shot.isFlying && !shot.isInCell && body.tag === Surface.flower;
    // a bee in its cell cannot be seen: the camera watches the opening
    shot.position.set(shot.isInCell ? openingX(body) : body.x, body.y, body.z);
    const jump = this.scratch.copy(shot.position).sub(this.lastPosition).length();
    shot.isFresh = this.isFirst || jump > 10 + 3 * shot.speed * dt;
  }

  private findTargetNormal(body: Body) {
    const { shot, targetNormal } = this;
    if (shot.isFlying) targetNormal.copy(UP);
    else if (shot.isInCell) targetNormal.set(cellFacing(body), 0, 0);
    else {
      const uprighting = shot.isOnFlower ? 1.2 * smooth(-0.5, 0, body.ny) : 0;
      targetNormal.set(body.nx, body.ny + uprighting, body.nz).normalize();
    }
  }

  private restart(look: Look) {
    const { shot, normal } = this;
    this.isFirst = false;
    this.lastPosition.copy(shot.position);
    this.lag.set(0, 0, 0);
    normal.copy(this.targetNormal);
    this.walking = shot.isFlying ? 0 : 1;
    this.inCell = shot.isInCell ? 1 : 0;
    this.boom.restart();
    this.eyeView = 0;
    this.farFocus = 0;
    this.playerTurning = 0;
    this.owedTurn = 0;
    this.isSettling = false;
    shot.yawRate = 0;
    shot.pitchRate = 0;
    this.roll = 0;
    this.lastYaw = look.yaw;
    this.lastPitch = look.pitch;
    this.grassTilt = 0;
    this.lastNormalYaw = Math.atan2(normal.x, normal.z);
    this.lastSteepness = Math.hypot(normal.x, normal.z);
  }

  /** The bee is taken to move evenly during a frame, so the lag does not tremble when the frame time varies. */
  private follow(body: Body) {
    const { shot, lag, normal, targetNormal } = this;
    const { dt, isInCell } = shot;
    const rate = body.mode === Mode.dance ? 2.2 : lerp(30, 18, this.walking) * 2.6 ** (1 - 2 * this.soft);
    const rest = Math.exp(-rate * dt);
    const gain = dt > MIN_FRAME_SECONDS ? (1 - rest) / (rate * dt) : 1;
    const step = this.scratch.copy(shot.position).sub(this.lastPosition);
    lag.scale(rest).addScaled(step, -gain);
    this.lastPosition.copy(shot.position);

    this.walking += ((shot.isFlying ? 0 : 1) - this.walking) * damp(shot.isFlying ? 5 : 8, dt);
    this.inCell += ((isInCell ? 1 : 0) - this.inCell) * damp(isInCell ? 12 : 4, dt);
    shot.walking = smooth(0, 1, this.walking);
    shot.inCell = this.inCell;

    // the opposite direction can only be reached around a side
    if (normal.dot(targetNormal) < -0.9) normal.addScaled(shot.right, 0.35);
    const angle = Math.acos(clamp(normal.dot(targetNormal), -1, 1));
    const maxShare = shot.isOnFlower && angle > 1e-3 ? (2.4 * dt) / angle : 1;
    normal.lerp(targetNormal, Math.min(damp(isInCell ? 20 : 8, dt), maxShare)).normalize();
    shot.steepness = Math.hypot(normal.x, normal.z);
    shot.normalYaw = Math.atan2(normal.x, normal.z);
    shot.atWall = shot.walking * shot.inside * smooth(0.5, 0.8, shot.steepness);
  }

  // ---- the view ----

  /** The view has changed since the last frame: that was the player. */
  private watchPlayer(look: Look) {
    const { dt } = this.shot;
    this.playerYaw = wrapPi(look.yaw - this.lastYaw);
    this.playerPitch = look.pitch - this.lastPitch;
    if (dt <= MIN_FRAME_SECONDS) return;
    const speed = Math.hypot(this.playerYaw * Math.cos(look.pitch), this.playerPitch) / dt;
    if (this.shot.isFlying) this.isSettling = true;
    else if (speed > PLAYER_TURNS[1]) this.isSettling = false;
    // reacts at once and forgets slowly
    if (speed > this.playerTurning) this.playerTurning = speed;
    else this.playerTurning += (speed - this.playerTurning) * damp(5, dt);
    this.playerTurning = Math.min(this.playerTurning, MAX_TURN_RATE);
  }

  /** 1 while the player leaves the view alone, 0 while the player turns it. */
  private freedom() {
    return 1 - smooth(PLAYER_TURNS[0], PLAYER_TURNS[1], this.playerTurning);
  }

  /** Walking around a steep surface turns the view along with it. */
  private turnWithSurface(body: Body, look: Look) {
    const { shot } = this;
    const { dt } = shot;
    const freedom = this.freedom();
    if (!shot.isInCell) {
      // over the top to the other side the direction flips at once: there the view stays where it is
      const steepness = Math.min(shot.steepness, this.lastSteepness);
      this.owedTurn += wrapPi(shot.normalYaw - this.lastNormalYaw) * smooth(0.35, 0.8, steepness) * shot.walking;
      // what the player turns meanwhile replaces it
      this.owedTurn *= freedom * shot.walking;
      const turn = this.ownTurn(this.owedTurn, 5);
      look.yaw += turn;
      this.owedTurn -= turn;
    }
    this.lastNormalYaw = shot.normalYaw;
    this.lastSteepness = shot.steepness;
    if (!shot.isLying) return;
    const maxPitch = body.mode === Mode.dead ? -0.62 : -0.72;
    if (look.pitch > maxPitch) look.pitch += this.ownTurn(maxPitch - look.pitch, 3) * freedom;
    if (body.mode === Mode.dead) look.yaw += dt * 0.16 * freedom;
  }

  /** The part of a turn that the camera makes by itself in this frame. */
  private ownTurn(angle: number, rate: number) {
    const { dt } = this.shot;
    return clamp(angle * damp(rate, dt), -MAX_OWN_TURN * dt, MAX_OWN_TURN * dt);
  }

  private viewPitch(look: Look) {
    return look.pitch - this.grassTilt * smooth(-1.25, -0.25, look.pitch);
  }

  /** Axes of the picture for the current view. */
  private setAxes(look: Look) {
    const sinYaw = Math.sin(look.yaw);
    const cosYaw = Math.cos(look.yaw);
    const pitch = this.viewPitch(look);
    const sinPitch = Math.sin(pitch);
    const cosPitch = Math.cos(pitch);
    this.cam.fwd.set(-sinYaw * cosPitch, sinPitch, -cosYaw * cosPitch);
    this.shot.right.set(cosYaw, 0, -sinYaw);
    this.shot.up.set(sinYaw * sinPitch, cosPitch, cosYaw * sinPitch);
  }

  /** Finds out how far the bee is from leaving the picture, and what to do about it. */
  private limitView(body: Body, look: Look) {
    const { shot, normal } = this;
    const { fwd } = this.cam;
    const isOnGround = body.mode === Mode.walk && body.tag === Surface.ground;
    const grassTilt = isOnGround ? 0.6 * smooth(0.6, 0.9, body.ny) : 0;
    this.grassTilt += (grassTilt - this.grassTilt) * damp(3.5, shot.dt);
    shot.halfHeight = this.cam.fov / 2;
    shot.halfWidth = Math.atan(Math.tan(shot.halfHeight) * shot.aspect);
    if (shot.atWall > 0.5 && !shot.isInCell) this.stopAtWall(look);
    this.setAxes(look);
    const onSurface = lerp(LOWEST_VIEW.surface, LOWEST_VIEW.wall, shot.atWall);
    shot.minElevation = lerp(-1.65, lerp(onSurface, LOWEST_VIEW.cell, shot.inCell), shot.walking);
    const elevation = Math.asin(clamp(-fwd.dot(normal), -1, 1));
    const maxOffset = this.maxOffsetInPicture();
    // looking up or down along a wall the camera rather comes closer to the wall than to lose the bee or to turn the view
    const lowest = clamp(elevation + maxOffset - 0.02, LOWEST_VIEW.surface, shot.minElevation);
    if (!shot.isInCell && shot.walking > 0.5) shot.minElevation = lerp(shot.minElevation, lowest, shot.atWall);
    const beyond = shot.minElevation - elevation - maxOffset;
    this.lookingAway = smooth(0, EYE_VIEW_ANGLE, beyond) * shot.walking * (1 - shot.inCell);
    if (beyond > 0) {
      this.turnToBee(look, maxOffset);
      this.setAxes(look);
    } else if (shot.walking > 0.9) this.isSettling = false;
    look.yaw = wrapPi(look.yaw);
    look.pitch = clamp(look.pitch, -1.5, 1.45);
  }

  /**
   * On an upright wall of the hive the view stops where the bee would leave the picture at the side. The limit does not
   * depend on the pitch: otherwise the view could turn away while it points up, and could not come down any more.
   */
  private stopAtWall(look: Look) {
    const { shot } = this;
    const limit = Math.PI / 2 - LOWEST_VIEW.wall + this.widestOffset();
    const yawFromNormal = wrapPi(look.yaw - shot.normalYaw);
    const excess = Math.abs(yawFromNormal) - limit;
    if (excess > 0) look.yaw -= Math.sign(yawFromNormal) * this.turnBack(excess, this.playerYaw);
  }

  /** Angle by which the bee may leave the centre of the picture to the side. */
  private widestOffset() {
    const { size, halfWidth } = this.shot;
    return clamp(halfWidth - this.bodyAngle() - (0.3 * size) / this.shownDistance(), 0.3 * halfWidth, 0.7 * halfWidth);
  }

  private shownDistance() {
    const { size, targetDistance } = this.shot;
    return Math.min(targetDistance, Math.max(this.boom.distance, 1.8 * size));
  }

  private bodyAngle() {
    return (0.58 * this.shot.size) / this.shownDistance();
  }

  /** Angle by which the bee may leave the centre of the picture, in the direction of the surface normal. */
  private maxOffsetInPicture() {
    const { shot, normal } = this;
    const { size, halfWidth, halfHeight } = shot;
    const nx = normal.dot(shot.right);
    const ny = normal.dot(shot.up);
    const length = Math.hypot(nx, ny) || 1;
    const distance = this.shownDistance();
    const bodyAngle = this.bodyAngle();
    const maxX = clamp(halfWidth - bodyAngle, 0.36 * halfWidth, 0.76 * halfWidth);
    const maxY = clamp(halfHeight - bodyAngle, 0.45 * halfHeight, 0.72 * halfHeight);
    const inPicture = 1 / Math.hypot(nx / length / maxX, ny / length / maxY);
    return lerp(inPicture - (0.3 * size * shot.walking) / distance, 0.04, shot.inCell);
  }

  /** Turns until fwd·normal ≤ -sin(minElevation - maxOffset): sideways on a steep surface, downwards on a level one. */
  private turnToBee(look: Look, maxOffset: number) {
    const { shot, normal } = this;
    const { steepness } = shot;
    const { fwd } = this.cam;
    const needed = Math.sin(shot.minElevation - maxOffset);
    const pitch = this.viewPitch(look);
    const cosPitch = Math.max(0.05, Math.cos(pitch));
    const yawFromNormal = wrapPi(look.yaw - shot.normalYaw);

    const cosMaxYaw = (needed + normal.y * fwd.y) / (Math.max(steepness, 1e-3) * cosPitch);
    const yawExcess = Math.max(0, Math.abs(yawFromNormal) - Math.acos(clamp(cosMaxYaw, -1, 1)));
    // at a wall of the hive `stopAtWall` has already turned the view
    const yawShare = smooth(0.3, 0.8, steepness);
    const isYawDone = shot.atWall > 0.5 && !shot.isInCell;

    // -sin(pitch)·n.y + cos(pitch)·across ≥ needed holds between two pitch angles
    const across = steepness * Math.cos(yawFromNormal);
    const phase = Math.atan2(across, normal.y);
    const centre = phase < -Math.PI / 2 ? phase + 2 * Math.PI : phase;
    const halfRange = Math.asin(clamp(needed / (Math.hypot(normal.y, across) || 1), -1, 1));
    const pitchAbove = pitch - (centre - halfRange);
    const pitchBelow = centre - Math.PI + halfRange - pitch;
    const pitchShare = cosMaxYaw > 1 ? 1 : 1 - yawShare;

    if (!isYawDone) look.yaw -= Math.sign(yawFromNormal) * this.turnBack(yawExcess * yawShare, this.playerYaw);
    if (pitchAbove > 0) look.pitch -= this.turnBack(pitchAbove * pitchShare, this.playerPitch);
    else if (pitchBelow > 0) look.pitch += this.turnBack(pitchBelow * pitchShare, this.playerPitch);
  }

  /**
   * How much of an excess is taken back in this frame. On a surface only while the bee walks or has just landed, and the
   * player leaves the view alone. In a cell and at a wall of the hive the player's own movement stops at the limit, and
   * only what is left over is turned gently.
   */
  private turnBack(excess: number, playerTurn: number) {
    const { shot } = this;
    if (shot.isInCell || shot.atWall > 0.5)
      return Math.max(this.ownTurn(excess, 4) * this.freedom(), Math.min(excess, Math.abs(playerTurn)));
    const need = this.isSettling ? 1 : smooth(2, 8, shot.speed);
    return this.ownTurn(excess, 2.5) * this.freedom() * need;
  }

  // ---- the wanted place ----

  /** Behind the bee and a little above it. On a surface the camera slides along it instead of sinking into it. */
  private choosePlace(body: Body) {
    const { shot, normal } = this;
    const { fwd } = this.cam;
    const { minElevation, backward } = shot;
    const sinElevation = -fwd.dot(normal);
    const elevation = Math.asin(clamp(sinElevation, -1, 1));
    const excess = (elevation - minElevation) / 0.07;
    // soft maximum of the elevation and its lower limit
    const softElevation = excess > 20 ? elevation : minElevation + 0.07 * Math.log1p(Math.exp(excess));
    const upFromSurface = normal.dot(shot.up);
    shot.lift = Math.max(0, softElevation - elevation) * Math.max(0, upFromSurface);

    const along = this.scratch.set(
      -fwd.x - normal.x * sinElevation,
      -fwd.y - normal.y * sinElevation,
      -fwd.z - normal.z * sinElevation,
    );
    const alongLength = along.length();
    if (alongLength > 0.06) along.scale(1 / alongLength);
    else {
      along.copy(this.lastDirection).addScaled(normal, -this.lastDirection.dot(normal));
      along.normalize();
    }
    backward.set(0, 0, 0).addScaled(along, Math.cos(softElevation)).addScaled(normal, Math.sin(softElevation));
    backward.normalize();
    // the tilt goes upwards in the picture: with the surface above, it would lead into the surface
    shot.tilt = this.chooseTilt() * (1 - smooth(0.2, -0.2, upFromSurface) * smooth(0.5, 0, elevation) * shot.walking);
    this.chooseDistance(body.mode);
  }

  private chooseTilt() {
    const { shot } = this;
    const moving = 0.15 + 0.03 * smooth(30, 80, shot.speed);
    const preferred = 0.11 * this.high * clamp(shot.halfHeight / 0.5, 0.6, 1.2);
    return lerp(lerp(moving, 0.12, shot.walking) + preferred, 0, shot.inCell) * (1 - smooth(0, 0.28, shot.lift));
  }

  private chooseDistance(mode: number) {
    const { shot } = this;
    const { dt, walking } = shot;
    this.modeDistance += ((MODE_DISTANCE[mode] ?? 1) - this.modeDistance) * damp(3, dt);
    this.zoom += (this.reach - this.zoom) * damp(10, dt);
    const flying = 10.6 + 1.2 * this.rush * smooth(20, 85, shot.speed);
    const outside = lerp(flying, shot.isLying ? 9.5 : 9.6, walking);
    shot.wantedDistance =
      lerp(lerp(outside, 9.2, shot.inside), 5, shot.inCell) *
      shot.size *
      this.modeDistance *
      this.zoom *
      (1 + shot.tallness * lerp(0.2, 0.4, walking));
    if (shot.isFresh) shot.targetDistance = shot.wantedDistance;
    else shot.targetDistance += (shot.wantedDistance - shot.targetDistance) * damp(5, dt);
  }

  /** The point the camera turns around: the bee with its lag, a little above the surface. */
  private placePivot(world: World) {
    const { shot } = this;
    const { size, position, followed, pivot } = shot;
    const { fwd } = this.cam;
    const lag = this.scratch.copy(this.lag);
    const lagForward = lag.dot(fwd);
    lag.addScaled(fwd, -lagForward);
    // to the side the lag tightens the closer the bee comes to the edge of the picture
    const lagSideways = lag.length();
    const maxSideways = Math.min(0.17, 0.3 * Math.tan(shot.halfWidth)) * shot.targetDistance;
    if (lagSideways > 1e-4) lag.scale((maxSideways * Math.tanh(lagSideways / maxSideways)) / lagSideways);
    lag.addScaled(fwd, size * Math.tanh(lagForward / size));
    followed.copy(position).add(lag);
    pivot.copy(followed).addScaled(this.normal, 0.3 * size * shot.walking);

    const fromBee = this.scratch.copy(pivot).sub(position);
    const length = fromBee.length();
    if (length <= 1e-3) return;
    const free = freeDistance(world, position, fromBee.scale(1 / length), length);
    if (free < length) pivot.copy(position).addScaled(fromBee, free);
  }

  /** Shift of the bee to the side of the picture that the player has chosen. */
  private setShoulder() {
    const { shot } = this;
    shot.shoulder = -this.aside * 0.34 * shot.halfWidth * (1 - shot.inCell) * (1 - this.eyeView);
  }

  private needsEyeView() {
    const { clearDistance, size } = this.shot;
    if (clearDistance < 1.1 * size) return true;
    return clearDistance <= 1.45 * size && this.eyeView > 0.5;
  }

  private placeCamera(world: World) {
    const { shot } = this;
    const { size, followed } = shot;
    const { pos, fwd } = this.cam;
    this.eyeView += ((this.needsEyeView() ? 1 : this.lookingAway) - this.eyeView) * damp(9, shot.dt);
    const distance = Math.max(this.boom.distance, 1.05 * size * (1 - this.eyeView));
    pos.copy(shot.pivot).addScaled(shot.direction, distance);
    if (this.eyeView > 0.01) {
      const eyes = followed.addScaled(fwd, 0.6 * size).addScaled(shot.up, 0.16 * size);
      pos.lerp(eyes, smooth(0, 1, this.eyeView));
    }
    pos.y = Math.max(pos.y, world.height(pos.x, pos.z) + MIN_CLEARANCE, world.water(pos.x, pos.z) + MIN_CLEARANCE);
    world.nearest(pos.x, pos.y, pos.z, hit, Surface.flower);
    if (hit.d < MIN_CLEARANCE) {
      const push = MIN_CLEARANCE - hit.d;
      pos.x += hit.nx * push;
      pos.y += hit.ny * push;
      pos.z += hit.nz * push;
    }
  }

  // ---- lens and movement of the picture ----

  private setLens() {
    const { shot, cam } = this;
    const { size, position, walking, inCell, tallness } = shot;
    const { pos, fwd } = cam;
    const dx = position.x - pos.x;
    const dy = position.y - pos.y;
    const dz = position.z - pos.z;
    const distance = Math.hypot(dx, dy, dz);
    this.hide = !shot.isInCell && distance < (this.hide ? 1.05 : 0.9) * size;

    const flying = 0.98 + 0.18 * this.rush * smooth(46, 82, shot.speed);
    const onSurface = lerp(lerp(0.86, 0.94, shot.inside), 0.84, inCell) + 0.42 * smooth(0, 0.28, shot.lift);
    const fov = lerp(flying, onSurface, walking) * this.wide;
    this.fov = shot.isFresh ? fov : this.fov + (fov - this.fov) * damp(5, shot.dt);
    cam.fov = clamp(this.fov * (1 + tallness * lerp(0.32, 0.5, walking)), 0.4, 1.9);
    cam.near = 0.06;
    cam.focus = Math.max(0.5 * size, dx * fwd.x + dy * fwd.y + dz * fwd.z + 0.25 * size);
    const outside = lerp(lerp(0.24, 0.12, smooth(5, 45, shot.speed)), 0.42, walking);
    // very close to the bee its body must not blur
    cam.aperture = lerp(outside, 0.17, shot.inside) * clamp((distance / size - 0.6) / 2.6, 0.12, 1);
    // looking away from the bee: the surroundings are sharp
    const away = Math.max(this.lookingAway > 0 ? 0.5 : 0, this.eyeView);
    this.farFocus += (away - this.farFocus) * damp(8, shot.dt);
    cam.focus = lerp(cam.focus, 30 * size, this.farFocus);
    cam.aperture *= 1 - 0.7 * this.farFocus;
  }

  private bankInTurns(body: Body, look: Look) {
    const { shot } = this;
    const { dt, right } = shot;
    const canMeasure = dt > MIN_FRAME_SECONDS;
    const yawRate = canMeasure ? clamp(wrapPi(look.yaw - this.lastYaw) / dt, -MAX_TURN_RATE, MAX_TURN_RATE) : 0;
    const pitchRate = canMeasure ? clamp((look.pitch - this.lastPitch) / dt, -MAX_TURN_RATE, MAX_TURN_RATE) : 0;
    this.lastYaw = look.yaw;
    this.lastPitch = look.pitch;
    shot.yawRate += (yawRate - shot.yawRate) * damp(6, dt);
    shot.pitchRate += (pitchRate - shot.pitchRate) * damp(6, dt);
    let roll = 0;
    if (this.bank && shot.isFlying) {
      const sideways = ((body.vx * right.x + body.vz * right.z) / 80) * 0.028;
      const turning = shot.yawRate * 0.01 * smooth(12, 60, shot.speed);
      roll = this.bank * clamp(sideways - turning, -0.04, 0.04) * (1 - shot.inside);
    }
    this.roll += (roll - this.roll) * damp(4, dt);
    this.cam.up.set(0, 1, 0).addScaled(right, this.roll);
  }

  private applyPunch(dt: number) {
    if (!this.punchSpring.step(dt)) return;
    const { cam } = this;
    const { right, up } = this.shot;
    const [x, y, z] = this.punchSpring.offset as [number, number, number];
    cam.fwd.addScaled(right, x).addScaled(up, y).normalize();
    cam.fov *= 1 - clamp(z, -0.12, 0.12);
    cam.up.addScaled(right, x * 0.55);
  }

  private applyShake(dt: number) {
    if (!(this.shake > 0.001)) return;
    const { cam, shake } = this;
    const { right, up, size } = this.shot;
    const angle = shake * shake * 0.011 + shake * 0.007;
    cam.fwd
      .addScaled(right, this.wobble(61, 0) * angle)
      .addScaled(up, this.wobble(73, 1) * angle)
      .normalize();
    cam.up.addScaled(right, this.wobble(49, 4) * angle * 1.4);
    cam.pos.addScaled(up, this.wobble(57, 2) * shake * 0.05 * size);
    this.shake *= Math.exp(-6.2 * dt);
  }

  private wobble(frequency: number, phase: number) {
    return Math.sin(this.time * frequency + phase) * 0.6 + Math.sin(this.time * frequency * 1.73 + phase * 2.1) * 0.4;
  }
}

/** Side to which the cell of the bee opens (-1 or 1), 0 outside of a cell. */
function cellFacing(body: Body): number {
  return body.mode === Mode.cell ? hatchFacing(body) : 0;
}

/** Where the camera looks while a bee leaves its cell: at the opening, then at the body. */
export function openingX(body: Body): number {
  return combMiddle(body.x) + hatchFacing(body) * (COMB.halfT + Math.max(OPENING_DISTANCE, hatchDepth(body)));
}
