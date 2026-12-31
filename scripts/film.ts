// Films the running game: a camera that a script controls, and the views that several scripts use.
//
// The functions with a `game` parameter run in the page. They are sent there as source text, so they can only use their
// parameters and what the page itself offers. `game` is the running game, `seconds` the time since the shot began.
import type { Page } from 'playwright-core';

/**
 * Camera: position x, y, z, target x, y, z and field of view (radians). Optional: opening of the lens (0: everything is
 * sharp), how far the camera leans to the side (radians), and the distance that is sharp (default: the target).
 */
type View = [
  x: number,
  y: number,
  z: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  fov: number,
  aperture?: number,
  roll?: number,
  focus?: number,
];
type PageFunction<Args extends unknown[]> = (game: any, seconds: number, ...args: Args) => unknown;

/** Source text of a page function that already has its arguments. */
export const inPage = <Args extends unknown[]>(fn: PageFunction<Args>, ...args: Args): string =>
  `(game,seconds)=>(${fn})(${['game', 'seconds', ...args.map((arg) => JSON.stringify(arg))].join(',')})`;

/** What a script can change while the game runs, as `window.film`. */
interface Film {
  running: boolean;
  /** Camera for every frame; null (or a function that returns null) leaves the game's own camera. */
  view: ((game: any, seconds: number) => View | null) | null;
  /** An animal that is only drawn, for every frame. */
  extra: ((game: any, seconds: number) => object | null) | null;
  startedAt: number;
}

/** Runs in the page: replaces the camera of the game and advances the frames while `film.running`. */
export function installFilm() {
  const page = window as any;
  const { game } = page;
  const film: Film = { running: true, view: null, extra: null, startedAt: 0 };
  page.film = film;
  const seconds = () => (performance.now() - film.startedAt) / 1000;

  // No marks on targets and no outline around them.
  game.effects.mark = () => {};
  game.rim = () => undefined;

  const camera = game.cam;
  const updateCamera = camera.update.bind(camera);
  camera.update = (...args: unknown[]) => {
    const view = film.view?.(game, seconds());
    updateCamera(...args);
    if (!view) return;
    const [x, y, z, targetX, targetY, targetZ, fov, aperture, roll = 0, focus] = view;
    const distance = Math.hypot(targetX - x, targetY - y, targetZ - z);
    const lens = camera.cam;
    lens.pos.set(x, y, z);
    lens.fwd.set((targetX - x) / distance, (targetY - y) / distance, (targetZ - z) / distance);
    // leaning: the upward direction moves towards the right side of the picture
    const across = Math.hypot(lens.fwd.x, lens.fwd.z) || 1;
    lens.up.set((-lens.fwd.z / across) * Math.sin(roll), Math.cos(roll), (lens.fwd.x / across) * Math.sin(roll));
    lens.fov = fov;
    lens.focus = focus ?? distance;
    if (aperture !== undefined) lens.aperture = aperture;
    lens.near = 0.08;
    camera.hide = 0;
  };

  const { critters } = game.scene;
  const beginCritters = critters.begin.bind(critters);
  const still = { id: 9001, vx: 0, vy: 0, vz: 0, nx: 0, ny: 1, nz: 0, hx: 1, hy: 0, hz: 0, mode: 1, act: 0, actT: 0 };
  critters.begin = (dt: number) => {
    beginCritters(dt);
    const extra = film.extra?.(game, seconds());
    if (extra) critters.add({ ...still, sp: 0, ...extra }, camera.cam, 0.033, null);
  };

  let last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (film.running) page.step(dt);
  };
  requestAnimationFrame(loop);
}

// ---- views ----

interface CreatureShot {
  kind: number;
  /** Position of the camera relative to the creature (cm). */
  distance: number;
  height: number;
  /** Height of the target above the creature (cm). */
  targetHeight?: number;
  fov?: number;
  /** Angle between its direction and the camera (radians), and how fast that grows (radians per second). */
  angle?: number;
  turnRate?: number;
}

/** The nearest creature of a kind, by default diagonally from the front. */
export function creatureView(game: any, seconds: number, shot: CreatureShot): View | null {
  const { kind, distance, height, targetHeight = 0, fov = 0.62, angle = 0.75, turnRate = 0 } = shot;
  const player = game.predictor.view;
  let nearest: any = null;
  let nearestDistance = 1e9;
  for (const [id, remote] of game.net.remotes) {
    if (remote.net.kind !== kind) continue;
    const seen = game.seen(id);
    if (!seen) continue;
    const away = Math.hypot(seen.x - player.x, seen.y - player.y, seen.z - player.z);
    if (away < nearestDistance) {
      nearestDistance = away;
      nearest = seen;
    }
  }
  if (!nearest) return null;
  const direction = Math.atan2(nearest.hz, nearest.hx) + angle + seconds * turnRate;
  const x = nearest.x + Math.cos(direction) * distance;
  const z = nearest.z + Math.sin(direction) * distance;
  return [x, nearest.y + height, z, nearest.x, nearest.y + targetHeight, nearest.z, fov];
}

/** The queen on her comb. The rates move the camera (cm/s). */
export function queenView(
  game: any,
  seconds: number,
  queenKind: number,
  shot: { distance: number; side: number; riseRate: number; sideRate: number },
): View | null {
  for (const [id, remote] of game.net.remotes) {
    if (remote.net.kind !== queenKind) continue;
    const queen = game.seen(id);
    if (!queen) continue;
    const x = queen.x + queen.nx * shot.distance;
    const y = queen.y + 0.4 + seconds * shot.riseRate;
    const z = queen.z + shot.side + seconds * shot.sideRate;
    return [x, y, z, queen.x, queen.y, queen.z, 0.6];
  }
  return null;
}

// ---- control from the script ----

/** The commands that the scripts give to a page with the game. */
export function director(page: Page) {
  /** Runs an expression in the page. */
  const evaluate = (expression: string) => page.evaluate(expression);
  /** Sends a development command to the game server. */
  const command = (options: object) => evaluate(`game.net.send(${JSON.stringify({ t: 'dev', ...options })})`);
  /** Moves the player to a height above the ground or the water. */
  const teleport = async (x: number, height: number, z: number) => {
    const surface = await evaluate(`Math.max(game.world.height(${x},${z}),game.world.water(${x},${z}))`);
    await command({ tp: [x, height + (surface as number), z] });
  };
  return { evaluate, command, teleport };
}

/** A cell in the brood nest, near the queen. */
export const BROOD_CELL = 17130;
/** Condition of the bee in all pictures. */
export const HEALTHY_FORAGER = { age: 22, energy: 92, hp: 100, heat: 36, nectar: 0 };
