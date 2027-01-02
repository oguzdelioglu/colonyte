// Puts a bee on its feet, for tests of what a player can do there.
import { Mode } from '../../../shared/actions.ts';
import { CELLS_PER_SIDE, COMB } from '../../../shared/world.ts';
import { inMode } from './conditions.ts';
import { evaluate, holdKey, sendDev, type View, waitUntil } from './page.ts';

/** A place on the ground. */
export interface Spot {
  x: number;
  z: number;
}
export type Place = readonly [x: number, y: number, z: number];
/** An open part of the meadow. */
export const MEADOW: Spot = { x: 300, z: 100 };

/** A grown bee that nothing keeps from flying, and that carries nothing. */
export const HEALTHY = {
  energy: 90,
  hp: 100,
  heat: 36,
  age: 22,
  wet: 0,
  stun: 0,
  nectar: 0,
  pollen: 0,
  water: 0,
  resin: 0,
};

/** The server and the prediction in the page agree that the bee stands or climbs. */
export const ON_FOOT = `${inMode(Mode.walk)}&&game.predictor.body.mode===${Mode.walk}`;
/** They agree that it flies, and not in the water. */
export const IN_THE_AIR = `${inMode(Mode.fly)}&&game.predictor.body.mode===${Mode.fly}&&!game.self.swim`;

const isNear = ({ x, z }: Spot) => `Math.hypot(game.self.x-(${x}),game.self.z-(${z}))<14`;

/** Goes down until the bee stands. */
export const land = (page: View) => holdKey(page, 'KeyC', ON_FOOT);

/** In the air above a place, in good health. */
export async function hoverAt(page: View, spot: Spot, height: number, changes: object = {}) {
  const { x, z } = spot;
  const y = await evaluate<number>(
    page,
    `Math.max(game.world.height(${x},${z}),game.world.water(${x},${z}))+${height}`,
  );
  await sendDev(page, { set: { ...HEALTHY, ...changes }, tp: [x, y, z] });
  await waitUntil(page, `${inMode(Mode.fly)}&&${isNear(spot)}`);
}

/** From here on a place counts as reached, in cm. */
const REACHED = 14;

/** In the air at a place, in good health, with the load that the bee has. */
export async function flyTo(page: View, [x, y, z]: Place) {
  await sendDev(page, { set: { energy: 90, hp: 100, heat: 36 }, tp: [x, y, z] });
  await waitUntil(
    page,
    `${inMode(Mode.fly)}&&Math.hypot(game.self.x-(${x}),game.self.y-(${y}),game.self.z-(${z}))<${REACHED}`,
  );
}

/** On the ground, in good health. */
export async function standAt(page: View, spot: Spot) {
  await hoverAt(page, spot, 6);
  await land(page);
}

interface FlowerWish {
  /** At least this much nectar and pollen, 0 to 15. */
  nectar?: number;
  pollen?: number;
  /** Which one of all that fit, as a share of the list. Two players take different ones. */
  which?: number;
}

/** On an open flower in the meadow. Returns its number. */
export async function standOnFlower(
  page: View,
  { nectar = 8, pollen = 8, which = 0.3 }: FlowerWish,
  load: object = {},
) {
  await waitUntil(page, 'game.net.flowers');
  const flower = await evaluate<{ id: number; top: [number, number, number] } | null>(
    page,
    `(()=>{const{world,net}=game;
      const all=world.flowers.filter(({id,species,x,y,z,ny})=>world.open[species]&&(net.flowers[id]&15)>=${nectar}
        &&net.flowers[id]>>4>=${pollen}&&y<60&&ny>.5&&Math.hypot(x,z)<1500);
      const one=all[Math.floor(all.length*${which})];
      return one?{id:one.id,top:[one.x+one.nx*4,one.y+one.ny*4,one.z+one.nz*4]}:null})()`,
  );
  if (!flower) throw new Error('no open flower with so much in it');
  const [x, y, z] = flower.top;
  await sendDev(page, { set: { ...HEALTHY, ...load }, tp: [x, y, z] });
  await waitUntil(page, `${inMode(Mode.fly)}&&${isNear({ x, z })}`);
  await land(page);
  await waitUntil(page, `game.predictor.body.ref===${flower.id}`);
  return flower.id;
}

/** Number of a cell. Sides are counted from the left: 0 and 1 belong to the left comb. */
export const cellAt = (side: number, row: number, column: number) => side * CELLS_PER_SIDE + row * COMB.cols + column;

/** On a cell of the comb. */
export async function standOnCell(page: View, cell: number, changes: object = {}) {
  await sendDev(page, { cell, set: { ...HEALTHY, ...changes } });
  const side = Math.floor(cell / CELLS_PER_SIDE);
  await waitUntil(
    page,
    `${ON_FOOT}&&game.predictor.body.ref===${side >> 1}&&Math.sign(game.predictor.body.nx)===${side & 1 ? 1 : -1}`,
  );
}
