// Close-ups of one insect, with the renderer of the start screen: every picture is the sum of many exposures through
// different points of the lens. The function runs in the page.
import type { Point } from './cameras.ts';
import type { Optics } from './optics.ts';

declare const optics: Optics;

/** Where the camera is at a moment, in the space of the insect: it looks towards -x, its left side is at +z. */
export interface PortraitKey {
  /** Seconds of the video. */
  at: number;
  camera: Point;
  target: Point;
  /** Field of view for wide pictures (degrees). */
  fov: number;
  lens: number;
  focus: Point;
  /** Speed of the insect: 1 is that of the start screen. */
  motion: number;
}

export interface PortraitPlan {
  /** 0 bee, 1 hornet */
  species: number;
  /** Exposures per picture. */
  samples: number;
  /** The way of the camera for wide and for tall pictures. Without keys: the picture of the start screen. */
  wide?: PortraitKey[];
  tall?: PortraitKey[];
  /** See `Optics.frame`. Only with keys. */
  aside?: number;
  /** How far the picture of the start screen comes nearer in one second (share). */
  approach?: number;
}

/** Replaces the frames of the game by the portrait. */
export function installPortrait(plan: PortraitPlan) {
  const { species, samples, wide, tall = wide, aside = 0, approach = 0 } = plan;
  const page = window as any;
  const { back, game } = page;
  const vector = (point: Point) => game.cam.cam.pos.clone().set(...point);
  const isTall = optics.tallness > 1;
  const keys = isTall ? tall : wide;
  const size = [innerWidth, innerHeight].map((pixels) => Math.round(pixels * devicePixelRatio));
  const pictureOfStartScreen = back.shotFor.bind(back);
  let seconds = 0;

  const keyAt = (time: number) => {
    const next = Math.max(
      1,
      keys!.findIndex(({ at }) => at > time),
    );
    const last = time >= keys!.at(-1)!.at ? keys!.length - 1 : next;
    const [from, to] = [keys![last - 1]!, keys![last]!];
    return { from, to, share: optics.clamp((time - from.at) / (to.at - from.at)), isLast: last === keys!.length - 1 };
  };
  const motionAt = (time: number) => {
    if (!keys) return 1;
    const { from, to, share } = keyAt(time);
    return optics.mix(from.motion, to.motion, share);
  };
  const shotAt = (width: number, height: number) => {
    if (!keys) {
      const shot = pictureOfStartScreen(width, height);
      return { ...shot, fov: shot.fov * (1 - approach * seconds) };
    }
    const { from, to, share, isLast } = keyAt(seconds);
    // the way to the last point gets faster and faster, the ways before are calm
    const eased = isLast && keys.length > 2 ? share ** 2.6 : Math.sin((share * Math.PI) / 2);
    const between = (a: Point, b: Point) => a.map((value, axis) => optics.mix(value, b[axis]!, eased)) as Point;
    const wideFov = Math.exp(optics.mix(Math.log(from.fov), Math.log(to.fov), eased)) * (Math.PI / 180);
    const camera = between(from.camera, to.camera);
    const target = between(from.target, to.target);
    return {
      camera: vector(camera),
      target: vector(optics.turnedTarget(camera, target, Math.tan(wideFov / 2), aside)),
      focus: vector(between(from.focus, to.focus)),
      lens: optics.mix(from.lens, to.lens, eased),
      fov: (2 * Math.atan(Math.tan(wideFov / 2) * optics.tallness) * 180) / Math.PI,
    };
  };

  Object.assign(back, {
    species,
    nextSpecies: species,
    entering: 1,
    samples,
    time: 0.5,
    measure: () => {},
    room: () => null,
    pictureSize: () => size,
    shotFor: shotAt,
  });
  page.step = (dt: number) => {
    back.draw(dt * motionAt(seconds));
    seconds += dt;
  };
  // the recording starts again from the beginning
  page.film.rewind = () => {
    seconds = 0;
  };
}
