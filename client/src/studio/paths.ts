// Moves the bees of the studio along their paths and fills the input of the animation, as the game does.
import { Act, Mode } from '../../../shared/actions.ts';
import type { AnimInput } from '../bee/animator.ts';
import { clamp } from '../engine/math.ts';
import type { Cell } from './cast.ts';
import { hillHeight, projectToHill } from './floor.ts';
import { type Settings, View } from './settings.ts';

/** Place on a path, before the height of the ground is added. */
interface Place {
  x: number;
  y: number;
  z: number;
  /** horizontal direction of the movement */
  forwardX: number;
  forwardZ: number;
}

const HOVER_HEIGHT = 1.35;
/** A landing with its approach takes this many seconds; the bee touches down after this share. */
const DIVE_SECONDS = 5;
const TOUCHDOWN = 0.625;
/** For AnimInput.ttc: no landing in sight. */
const FAR_FROM_LANDING = 9;
/** At the start there is no speed yet, because the bees have just been placed. */
const SETTLING_SECONDS = 0.1;

function walkRadius({ seed }: Cell, view: View): number {
  if (view === View.gallery) return 0.9;
  return view === View.single ? 2.6 : 3 + ((seed * 2.7) % 9);
}

function walk(cell: Cell, view: View, t: number): Place {
  const speed = 3.6;
  const radius = walkRadius(cell, view);
  const angle = (t * speed) / radius + cell.seed;
  return {
    x: cell.x + Math.cos(angle) * radius,
    y: 0,
    z: cell.z + Math.sin(angle) * radius,
    forwardX: -Math.sin(angle),
    forwardZ: Math.cos(angle),
  };
}

function figureOfEight(cell: Cell, view: View, t: number): Place {
  const isGallery = view === View.gallery;
  const size = isGallery ? 0.75 : 26;
  const angle = t * (isGallery ? 2.6 : 1.55);
  const dx = Math.cos(angle);
  const dz = Math.cos(angle * 2) * 0.9;
  const length = Math.hypot(dx, dz);
  return {
    x: cell.x + Math.sin(angle) * size,
    y: Math.sin(angle * 1.3) * size * 0.12,
    z: cell.z + Math.sin(angle * 2) * size * 0.45,
    forwardX: dx / length,
    forwardZ: dz / length,
  };
}

/** Lands again and again. Also sets the movement mode and the time until landing. */
function dive(cell: Cell, input: AnimInput, t: number): Place {
  const progress = (t % DIVE_SECONDS) / DIVE_SECONDS;
  if (progress > TOUCHDOWN) input.mode = Mode.walk;
  input.secondsToLanding = progress < TOUCHDOWN ? (TOUCHDOWN - progress) * DIVE_SECONDS : 0;
  return {
    x: cell.x + 10 * (1 - clamp(progress * 1.6)) ** 1.5,
    y: 7 * (1 - clamp(progress * 1.6)) ** 2,
    z: cell.z,
    forwardX: -1,
    forwardZ: 0,
  };
}

function roam({ seed }: Cell, t: number): Place {
  const width = 6 + ((seed * 3.1) % 14);
  const depth = 6 + ((seed * 5.7) % 14);
  const angle = t * (0.5 + (seed % 1) * 0.5) + seed * 9;
  const x = Math.sin(angle) * width;
  const z = Math.sin(angle * 1.31 + seed) * depth;
  const next = angle + 0.02;
  const dx = Math.sin(next) * width - x;
  const dz = Math.sin(next * 1.31 + seed) * depth - z;
  const length = Math.hypot(dx, dz) || 1;
  return {
    x,
    y: 1.5 + 2.6 * (1 + Math.sin(angle * 0.9 + seed * 2)),
    z,
    forwardX: dx / length,
    forwardZ: dz / length,
  };
}

function placeOnPath(cell: Cell, view: View, input: AnimInput, t: number): Place {
  switch (cell.path) {
    case 'walk':
      return walk(cell, view, t);
    case 'eight':
      return figureOfEight(cell, view, t);
    case 'dive':
      return dive(cell, input, t);
    case 'roam':
      return roam(cell, t);
    case 'none':
      return { x: cell.x, y: 0, z: cell.z, forwardX: -1, forwardZ: 0 };
  }
}

function fly(input: AnimInput, { x, y, z, forwardX, forwardZ }: Place, isGallery: boolean) {
  input.x = x;
  input.y = HOVER_HEIGHT + y + (isGallery ? -0.35 : 0) + hillHeight(x, z, 0);
  input.z = z;
  input.fx = forwardX;
  input.fy = 0;
  input.fz = forwardZ;
  input.ux = 0;
  input.uy = 1;
  input.uz = 0;
}

const surface = [0, 0, 0, 0, 1, 0];

/** Puts the animal on the ground and turns it along the slope. */
function stand(input: AnimInput, { x, z, forwardX, forwardZ }: Place, hillScale: number, height: number) {
  projectToHill(x, z, hillScale, surface);
  const [groundX, groundY, groundZ, ux, uy, uz] = surface as [number, number, number, number, number, number];
  const intoGround = forwardX * ux + forwardZ * uz;
  const fx = forwardX - ux * intoGround;
  const fy = -uy * intoGround;
  const fz = forwardZ - uz * intoGround;
  const length = Math.hypot(fx, fy, fz);
  input.ux = ux;
  input.uy = uy;
  input.uz = uz;
  input.fx = fx / length;
  input.fy = fy / length;
  input.fz = fz / length;
  input.x = groundX + ux * height;
  input.y = groundY + uy * height;
  input.z = groundZ + uz * height;
}

/** Height of the hills; the gallery is flat. */
export const hillScale = ({ view, hill }: Settings) => (view === View.gallery ? 0 : hill);

/** Seconds since the action began; stinging and biting repeat. */
function actionTime(act: number, t: number): number {
  if (act === Act.sting) return t % 1.6;
  return act === Act.bite ? t % 0.8 : t;
}

const isInAir = (mode: number) => mode === Mode.fly || mode === Mode.held || mode === Mode.grapple;

/** Moves a bee to its place at time t. */
export function moveCell(cell: Cell, settings: Settings, t: number, dt: number) {
  const { input, anim } = cell.a;
  const { view } = settings;
  input.act = cell.act;
  input.mode = cell.mode;
  input.actT = actionTime(cell.act, t);
  input.age = settings.age;
  input.wet = settings.wet;
  input.pollen = settings.pollen;
  input.nectar = settings.nectar;
  input.dust = settings.dust;
  input.inside = settings.inside;
  input.heat = settings.heat;
  input.wear = settings.wear;
  input.pollenColor = [0.72, 0.36, 0.03];
  input.secondsToLanding = FAR_FROM_LANDING;
  if (dt <= 0) return;

  const { x: oldX, y: oldY, z: oldZ } = input;
  const place = placeOnPath(cell, view, input, t);
  if (isInAir(input.mode)) fly(input, place, view === View.gallery);
  else stand(input, place, hillScale(settings), anim.plan.stand * anim.plan.scale);
  const isSettling = t < SETTLING_SECONDS;
  input.vx = isSettling ? 0 : (input.x - oldX) / dt;
  input.vy = isSettling ? 0 : (input.y - oldY) / dt;
  input.vz = isSettling ? 0 : (input.z - oldZ) / dt;
}
