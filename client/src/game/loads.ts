// What a bee carries or fills itself with: the colours, and which work moves what.
import { Hint, type Load } from '../../../shared/actions.ts';
import { toLinear } from '../bee/looks.ts';
import type { RGB } from '../world/effects/palette.ts';
import { pollenColorOf } from './pose.ts';

/** What has a gauge of its own. A rest fills that of the energy. */
export type Stock = Exclude<Load, 'rest'>;

/** As on the screen, `#rrggbb`. */
export const LOAD_COLORS: Record<Stock, string> = {
  nectar: '#e9a02a',
  pollen: '#ffd76a',
  water: '#5fb9dc',
  resin: '#a3502a',
  jelly: '#e8dcb8',
  energy: '#f5b335',
};

export const stockOf = (load: Load): Stock => (load === 'rest' ? 'energy' : load);

const CARGO: ReadonlySet<Load> = new Set<Load>(['nectar', 'pollen', 'water', 'resin']);
/** Whether it is brought home. The other loads stay in the bee. */
export const isCargo = (load: Load) => CARGO.has(load);

/** The colour in the light of the world. Pollen has that of the flowers it comes from. */
export const worldColorOf = (stock: Stock, pollenSpecies: number): RGB =>
  stock === 'pollen' ? pollenColorOf(pollenSpecies) : toLinear(LOAD_COLORS[stock]);

/** What a kind of work with the use key moves: into the bee, or out of it. */
interface Flow {
  stocks: readonly Stock[];
  isGiven: boolean;
}
const taken = (...stocks: Stock[]): Flow => ({ stocks, isGiven: false });
const given = (...stocks: Stock[]): Flow => ({ stocks, isGiven: true });

const FLOWS: Record<number, Flow> = {
  [Hint.nectar]: taken('nectar', 'pollen'),
  [Hint.pollen]: taken('pollen'),
  [Hint.water]: taken('water'),
  [Hint.resin]: taken('resin'),
  [Hint.dew]: taken('nectar'),
  [Hint.eat]: taken('energy'),
  [Hint.eatPollen]: taken('jelly'),
  [Hint.rest]: taken('energy'),
  [Hint.drinkSap]: taken('energy'),
  [Hint.secretion]: taken('energy'),
  [Hint.storeNectar]: given('nectar'),
  [Hint.storePollen]: given('pollen'),
  [Hint.cool]: given('water'),
  [Hint.propolis]: given('resin'),
};
export const flowOf = (hint: number): Flow | undefined => FLOWS[hint];
