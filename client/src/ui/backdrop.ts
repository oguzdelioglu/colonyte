// The macro scene behind the start screen and on the life card. It shares its models with the game and has its own
// renderer.
import type { Crew } from '../bee/crew.ts';
import { hoverBones, hoverMatrix } from '../bee/hover.ts';
import { drawMeadow, HERO_SHOT, Portrait, type Poser, type Shot } from '../bee/portrait.ts';
import { BeeRenderer } from '../bee/renderer.ts';
import { FINAL_F, MEADOW_F } from '../bee/shaders.ts';
import {
  bindTarget,
  canvas,
  FULLSCREEN_VERTEX,
  fullscreen,
  gl,
  Program,
  type Target,
  target,
  texture,
} from '../engine/gl.ts';
import { eulerMat, mul, V3 } from '../engine/math.ts';
import type { Quality } from '../engine/quality.ts';
import { pixelRatio } from '../game/seat.ts';

const HORNET = 1;
/** Hairs of the finest coat. With fewer hairs each one becomes wider, up to a limit. */
const FULL_COAT_HAIRS = 57000;
const MAX_HAIR_WIDTH = 2.6;

/** Seconds for the entrance, for flying away, and for coming back when the player changes the mind. */
const ENTER_SECONDS = 1.5;
const LEAVE_SECONDS = 0.42;
const RETURN_SECONDS = 0.3;

/** Largest size of the shorter side, in pixels. */
const MAX_SIDE: Record<Quality['name'], number> = { high: 1440, mid: 1080, low: 900 };
/** Wider pictures show the bee beside the text, narrower ones above it. */
const WIDE_ASPECT = 1.25;
const HERO_ASPECT = 1.7778;
const SHUTTER_SECONDS = 0.016;
/** Width of the bee in the hero shot, seen from the camera (tangent), and the direction to its middle (radians). */
const BEE_WIDTH = 0.278;
const BEE_DIRECTION = 0.541;
/** Share of the free space that the insect may fill, and how much smaller it may get for that. */
const FILL = 0.92;
const MAX_SHRINKING = 1.3;
const RADIANS = Math.PI / 180;

/** The speed is measured over so many frames. */
const MEASURED_FRAMES = 24;
/** Slower frames lower the quality. */
const SLOW_FRAME_SECONDS = 0.027;

const PHOTO_TIME = 0.72;
const PHOTO_SHUTTER_SECONDS = 0.012;
/** At this moment both pairs of wings are up. */
const COUPLE_TIME = 0.785;

/** Two bees face to face, seen from the front and a little from above. */
const COUPLE_SHOT: Shot = {
  target: new V3(0, -1.75, 0),
  camera: new V3(0, 3.1, 13.4),
  fov: 38,
  lens: 0.05,
  focus: new V3(0, 0.1, 0.8),
};
/** Where each of them is, and how far it is turned around the upright axis, in radians. */
const COUPLE = [
  { place: new V3(-1.6, 0.14, 0.1), turn: Math.PI - 0.5, ahead: 0.75 },
  { place: new V3(1.6, -0.08, 0), turn: 0.5, ahead: 0 },
] as const;
const COUPLE_SHADOW_REACH = 4.6;

const easeOut = (progress: number) => 1 - (1 - progress) ** 3;

/** Shows the blurred meadow of the scene while the models are prepared. */
export function meadowOnly() {
  const scale = pixelRatio(1.5);
  canvas.width = Math.max(2, Math.round(innerWidth * scale));
  canvas.height = Math.max(2, Math.round(innerHeight * scale));
  const meadow = target(canvas.width, canvas.height);
  const empty = texture(1, 1, new Uint8Array(4));
  const meadowProgram = new Program('meadow', FULLSCREEN_VERTEX, MEADOW_F);
  const finalProgram = new Program('final', FULLSCREEN_VERTEX, FINAL_F);
  gl.disable(gl.BLEND);
  drawMeadow(meadowProgram, meadow);
  finalProgram.set({ a: empty, b: meadow.tex });
  fullscreen(finalProgram, null);
  meadow.free();
  gl.deleteTexture(empty);
}

/** Copies a render target into a 2D canvas. */
function toCanvas(source: Target, width: number, height: number): HTMLCanvasElement {
  const pixels = new Uint8Array(width * height * 4);
  bindTarget(source);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  const result = document.createElement('canvas');
  result.width = width;
  result.height = height;
  const context = result.getContext('2d')!;
  const image = context.createImageData(width, height);
  const rowBytes = width * 4;
  // WebGL starts with the lowest row, a canvas with the highest.
  for (let y = 0; y < height; y++) {
    const row = pixels.subarray((height - 1 - y) * rowBytes, (height - y) * rowBytes);
    image.data.set(row, y * rowBytes);
  }
  for (let alpha = 3; alpha < image.data.length; alpha += 4) image.data[alpha] = 255;
  context.putImageData(image, 0, 0);
  return result;
}

function photoShot(species: number, isTall: boolean): Shot {
  const isHornet = species === HORNET;
  if (isTall) return { ...HERO_SHOT, target: new V3(-0.2, -1.12, 0), fov: isHornet ? 32 : 27.5 };
  return { ...HERO_SHOT, target: new V3(-0.28, 0.02, 0), fov: isHornet ? 21 : 18.2 };
}

const ORIGIN = new V3();
/** Hovers at another place than in the middle, and turned. */
const hoverAt =
  (place: V3, turn: number): Poser =>
  (time, camera, pose) => {
    hoverBones(time, pose);
    return mul(eulerMat(0, turn, 0, place.clone().sub(camera)), hoverMatrix(time, ORIGIN));
  };

/** The hero shot, turned and widened so that the insect stands in the middle of the free space. */
function shotInRoom(aspect: number, zoom: number, [left, right]: readonly [number, number]): Shot {
  const { camera } = HERO_SHOT;
  const neededFov = (2 * Math.atan((BEE_WIDTH * zoom) / (2 * aspect * (right - left) * FILL))) / RADIANS;
  const fov = Math.min(HERO_SHOT.fov * MAX_SHRINKING, Math.max(HERO_SHOT.fov, neededFov)) * Math.sqrt(zoom);
  const offset = Math.atan((left + right - 1) * Math.tan((fov * RADIANS) / 2) * aspect);
  const x = camera.x + camera.z * Math.tan(BEE_DIRECTION - offset);
  return { ...HERO_SHOT, target: new V3(x, HERO_SHOT.target.y, 0), fov };
}

export class Backdrop {
  /** The insect in the picture: 0 bee, 1 hornet. */
  species = 0;
  /** Left and right edge of the free space on a wide screen, as shares of the width; null: everything right of the text. */
  room: () => readonly [number, number] | null = () => null;
  /** What the player wears on the chosen side, packed as in shared/lineage.ts. */
  style: () => number = () => 0;
  /** An open window stands beside the insect, and the player looks at both. */
  isWatched = false;
  private readonly crew: Crew;
  private readonly quality: Quality;
  private renderer: BeeRenderer | null = null;
  private portrait: Portrait | null = null;
  private time = 0;
  /** Samples per picture for the motion blur. */
  private samples: number;
  /** Factor of the resolution, lowered on slow devices. */
  private resolution = 1;
  /** Time and number of the frames that are being measured. */
  private measuredSeconds = 0;
  private measuredFrames = 0;
  private nextSpecies = 0;
  /** Progress of the entrance, 0..1. */
  private entering = 0;
  /** Progress of flying away after the other side was chosen, 0..1. */
  private leaving = 0;

  constructor(crew: Crew, quality: Quality) {
    this.crew = crew;
    this.quality = quality;
    this.samples = quality.portraitN;
  }

  /** The player chose a side: the other insect comes flying. */
  pick(species: number) {
    this.nextSpecies = species;
    if (this.entering <= 0) this.species = species;
  }

  draw(dt: number) {
    this.updateChange(dt);
    const [width, height] = this.pictureSize();
    const portrait = this.portraitOfSize(width, height);
    this.prepare(portrait, this.style());
    portrait.shot = this.shotFor(width, height);
    const arrival = 1 - easeOut(this.entering);
    const departure = this.leaving * this.leaving;
    portrait.poser = (time, camera, pose) => {
      hoverBones(time, pose);
      const matrix = [...(hoverMatrix(time, camera) as ArrayLike<number> as number[])];
      matrix[12] = matrix[12]! + arrival * 7.5 - departure * 9;
      matrix[13] = matrix[13]! + arrival * 1.6 + departure * 1.4;
      matrix[14] = matrix[14]! - arrival * 2.4 + departure * 1.2;
      return matrix;
    };
    this.time += dt;
    portrait.draw(this.time, this.samples, SHUTTER_SECONDS);
    if (dt < 0.2 && dt > 0) this.measure(dt);
  }

  private updateChange(dt: number) {
    if (this.nextSpecies !== this.species) {
      this.leaving += dt / LEAVE_SECONDS;
      if (this.leaving >= 1) {
        this.species = this.nextSpecies;
        this.leaving = 0;
        this.entering = 0;
      }
    } else if (this.leaving > 0) {
      this.leaving = Math.max(0, this.leaving - dt / RETURN_SECONDS);
    }
    this.entering = Math.min(1, this.entering + dt / ENTER_SECONDS);
  }

  private pictureSize() {
    const scale = pixelRatio(2) * this.resolution;
    const width = innerWidth * scale;
    const height = innerHeight * scale;
    const limit = Math.min(1, MAX_SIDE[this.quality.name] / Math.min(width, height));
    return [Math.max(2, Math.round(width * limit)), Math.max(2, Math.round(height * limit))] as const;
  }

  private portraitOfSize(width: number, height: number): Portrait {
    if (!this.portrait || this.portrait.W !== width || this.portrait.H !== height) {
      this.portrait?.free();
      this.portrait = this.createPortrait(width, height);
      canvas.width = width;
      canvas.height = height;
    }
    return this.portrait;
  }

  private createPortrait(width: number, height: number, shadowReach?: number): Portrait {
    if (!this.renderer) {
      this.renderer = new BeeRenderer(4, this.crew.bump, true);
      this.renderer.species = this.crew.renderer.species;
    }
    return new Portrait(this.renderer, width, height, Math.max(2, this.quality.msaa), shadowReach);
  }

  private prepare(portrait: Portrait, style: number) {
    const hairCount = this.crew.renderer.species[this.species]!.hair?.count ?? 0;
    portrait.species = this.species;
    portrait.style = style;
    portrait.lod = 0;
    portrait.hairs = Math.min(hairCount, this.quality.heroHair);
    portrait.hairW =
      this.species === 0 ? Math.min(MAX_HAIR_WIDTH, Math.sqrt(FULL_COAT_HAIRS / Math.max(1, portrait.hairs))) : 1;
  }

  /** On a tall screen the insect is in the upper half and the text in the lower half. */
  private shotFor(width: number, height: number): Shot {
    const aspect = width / height;
    const zoom = this.species === HORNET ? 1.16 : 1;
    const room = this.room();
    if (aspect > WIDE_ASPECT && room) return shotInRoom(aspect, zoom, room);
    if (aspect > WIDE_ASPECT) {
      const missing = Math.max(0, HERO_ASPECT - aspect);
      return {
        ...HERO_SHOT,
        target: new V3(-1.45 + missing * 1.2, 0.17, 0),
        fov: HERO_SHOT.fov * zoom * (1 + missing * 0.35),
      };
    }
    return {
      target: new V3(-0.15, -1.72, 0),
      camera: new V3(-6.6, 2.35, 11.2),
      fov: (21 / Math.max(0.42, Math.min(1, aspect))) * 0.82 * zoom,
      lens: 0.04,
      focus: new V3(-0.35, 0, 0.35),
    };
  }

  /** On a slow device first the samples go down, then the resolution. */
  private measure(dt: number) {
    this.measuredSeconds += dt;
    this.measuredFrames++;
    if (this.measuredFrames < MEASURED_FRAMES) return;
    const average = this.measuredSeconds / this.measuredFrames;
    this.measuredSeconds = 0;
    this.measuredFrames = 0;
    if (average <= SLOW_FRAME_SECONDS) return;
    if (this.samples > 2) this.samples >>= 1;
    else if (this.resolution > 0.55) this.resolution *= 0.82;
  }

  /** A single picture in high quality, for the life card. style: what the insect wears. */
  photo(species: number, width: number, height: number, style = 0): HTMLCanvasElement {
    const shownSpecies = this.species;
    this.species = species;
    const portrait = this.createPortrait(width, height);
    this.prepare(portrait, style);
    portrait.shot = photoShot(species, height > width);
    const picture = this.shoot(portrait);
    this.species = shownSpecies;
    return picture;
  }

  /** Two bees face to face, for the page of an adventure. styles: what the left and the right one wear. */
  photoOfTwo(width: number, height: number, styles: readonly [number, number]): HTMLCanvasElement {
    const shownSpecies = this.species;
    this.species = 0;
    const portrait = this.createPortrait(width, height, COUPLE_SHADOW_REACH);
    const [left, right] = COUPLE;
    this.prepare(portrait, styles[1]);
    portrait.poser = hoverAt(right.place, right.turn);
    portrait.companion = { style: styles[0], poser: hoverAt(left.place, left.turn), ahead: left.ahead };
    portrait.shot = COUPLE_SHOT;
    const picture = this.shoot(portrait, COUPLE_TIME);
    this.species = shownSpecies;
    return picture;
  }

  /** Takes the picture and frees the portrait. */
  private shoot(portrait: Portrait, time = PHOTO_TIME): HTMLCanvasElement {
    const { W, H } = portrait;
    const output = target(W, H, { fmt: gl.RGBA8 });
    portrait.draw(time, this.quality.name === 'high' ? 32 : 12, PHOTO_SHUTTER_SECONDS, output);
    const picture = toCanvas(output, W, H);
    output.free();
    portrait.free();
    return picture;
  }

  free() {
    this.portrait?.free();
    this.portrait = null;
  }
}
