// The hands of the filmed player: they hold keys and turn the view the way a person does, through the input of the game.
import type { Page } from 'playwright-core';

/** What the player looks at: a being, a place, or a direction. */
export type Aim =
  { id: number; lift?: number } | { x: number; y: number; z: number } | { yaw: number; pitch: number } | null;

/** Runs in the page. */
function installPilot() {
  const { game } = window as any;
  const { input } = game;
  /** How quickly the view follows (1/s), its highest speed (rad/s), and how much a hand trembles (rad). */
  const [stiffness, topSpeed, tremble] = [7, 3.4, 0.006];
  const pilot = {
    aim: null as any,
    circling: 0,
    isPursuing: false,
    moves: null as any,
    time: 0,
    speedYaw: 0,
    speedPitch: 0,
  };
  (window as any).pilot = pilot;
  const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
  const limit = (value: number, most: number) => Math.max(-most, Math.min(most, value));

  const directionOf = (aim: any): [number, number] | null => {
    if (aim.yaw !== undefined) return [aim.yaw, aim.pitch];
    const target = aim.id === undefined ? aim : game.seen(aim.id);
    if (!target) return null;
    const { view } = game.predictor;
    const [x, y, z] = [target.x - view.x, target.y + (aim.lift ?? 0) - view.y, target.z - view.z];
    const across = Math.hypot(x, z);
    // right beside the target the direction says nothing
    return across < 2.5 ? null : [Math.atan2(-x, -z), limit(Math.atan2(y, across), 0.9)];
  };

  // a role in the crew moves the player: its wish takes the place of the keys
  const { assist } = game;
  const steer = assist.steer.bind(assist);
  assist.steer = (wish: number[], buttons: number, ...rest: unknown[]) => {
    const { moves } = pilot;
    if (!moves) return steer(wish, buttons, ...rest);
    [wish[0], wish[1], wish[2]] = [moves.x, moves.y, moves.z];
    return moves.buttons ?? 0;
  };

  const poll = input.poll.bind(input);
  /** Flies after the target and stops when it is near; the attack aid of the game does the rest. */
  const pursue = () => {
    const target = game.seen(pilot.aim?.id);
    if (!target) return;
    const { view } = game.predictor;
    const distance = Math.hypot(target.x - view.x, target.y - view.y, target.z - view.z);
    const press = (key: string, isDown: boolean) => (isDown ? input.heldKeys.add(key) : input.heldKeys.delete(key));
    press('KeyW', distance > 6);
    press('ShiftLeft', distance > 40);
  };
  input.poll = (dt: number) => {
    if (pilot.isPursuing) pursue();
    poll(dt);
    pilot.time += dt;
    if (pilot.aim?.yaw !== undefined) pilot.aim.yaw += pilot.circling * dt;
    const wanted = pilot.aim && directionOf(pilot.aim);
    const { time } = pilot;
    const [toYaw, toPitch] = wanted
      ? [
          wrap(wanted[0] + tremble * (Math.sin(time * 1.9) + Math.sin(time * 3.1)) - input.yaw),
          wanted[1] + tremble * Math.sin(time * 2.3) - input.pitch,
        ]
      : [0, 0];
    // a spring without overshoot
    pilot.speedYaw += (stiffness ** 2 * toYaw - 2 * stiffness * pilot.speedYaw) * dt;
    pilot.speedPitch += (stiffness ** 2 * toPitch - 2 * stiffness * pilot.speedPitch) * dt;
    pilot.speedYaw = limit(pilot.speedYaw, topSpeed);
    pilot.speedPitch = limit(pilot.speedPitch, topSpeed);
    if (!wanted) return;
    input.yaw = wrap(input.yaw + pilot.speedYaw * dt);
    input.pitch += pilot.speedPitch * dt;
    input.idle = 0;
    input.secondsSinceLook = 0;
  };
}

/** What the role of a player does at this moment. */
export type StarMoves = { x: number; y: number; z: number; buttons?: number; yaw?: number; pitch?: number };

export class Pilot {
  private readonly page: Page;

  private constructor(page: Page) {
    this.page = page;
  }

  static async install(page: Page) {
    await page.evaluate(installPilot);
    return new Pilot(page);
  }

  look(aim: Aim) {
    return this.page.evaluate((value) => {
      (window as any).pilot.aim = value;
    }, aim);
  }

  /** Moves the player as a role wants it; null: the keys count again. */
  follow(moves: StarMoves | null) {
    return this.page.evaluate((value) => {
      const { pilot } = window as any;
      pilot.moves = value;
      if (value?.yaw !== undefined) pilot.aim = { yaw: value.yaw, pitch: value.pitch ?? -0.05 };
    }, moves);
  }

  /** Moves the camera nearer (below 1) or further away. */
  zoom(factor: number) {
    return this.page.evaluate((value) => (window as any).game.input.onZoom(value), factor);
  }

  /** Flies after a being, or no longer. */
  async pursue(id: number | null) {
    if (id !== null) await this.look({ id });
    await this.page.evaluate((isPursuing) => {
      (window as any).pilot.isPursuing = isPursuing;
    }, id !== null);
    if (id === null) await this.release('KeyW', 'ShiftLeft');
  }

  /** From now on the view goes around by itself (rad/s), while it has a direction and no target. */
  circle(speed: number) {
    return this.page.evaluate((value) => {
      (window as any).pilot.circling = value;
    }, speed);
  }

  hold(...codes: string[]) {
    return this.setKeys(codes, true);
  }

  release(...codes: string[]) {
    return this.setKeys(codes, false);
  }

  async tap(code: string, milliseconds = 90) {
    await this.hold(code);
    await this.page.waitForTimeout(milliseconds);
    await this.release(code);
  }

  /** Keys and mouse buttons, on phones as well: there the thumbs would do the same. */
  private setKeys(codes: string[], isDown: boolean) {
    return this.page.evaluate(
      ([keys, down]) => {
        const { heldKeys } = (window as any).game.input;
        for (const key of keys) down ? heldKeys.add(key) : heldKeys.delete(key);
      },
      [codes, isDown] as const,
    );
  }
}
