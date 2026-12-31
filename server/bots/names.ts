// Names of the bots: invented ones from the life of bees and hornets, half of them English and half Turkish.
import { markedBotName } from '../../shared/bots.ts';

const BEE_NAMES = [
  'Amber',
  'Bıcır',
  'Biscuit',
  'Bitter',
  'Bumble',
  'Çiçek',
  'Cloverly',
  'Daisy Dust',
  'Dandelion',
  'Damla',
  'Fidan',
  'Fuzzball',
  'Goldie',
  'Honeydew',
  'Kehribar',
  'Lavanta',
  'Lokum',
  'Marigold',
  'Maydanoz',
  'Meadowsweet',
  'Mırıl',
  'Nane',
  'Nectarine',
  'Papatya',
  'Petal',
  'Peteksu',
  'Pıtırcık',
  'Pollen',
  'Polenya',
  'Reyhan',
  'Sunny Side',
  'Şekerpare',
  'Thistle',
  'Tomurcuk',
  'Tüylü',
  'Vızvız',
  'Waggle',
  'Wildflower',
  'Yonca',
  'Zigzag',
];
const HORNET_NAMES = ['Barut', 'Bramble', 'Diken', 'Ember', 'Kıvılcım', 'Nettle', 'Poyraz', 'Rust', 'Thorn', 'Zıpkın'];

/** A marked name that nobody else has, or '' when all are taken. */
export function chooseBotName(isHornet: boolean, taken: ReadonlySet<string>, pick: (names: string[]) => string) {
  const free = (isHornet ? HORNET_NAMES : BEE_NAMES).map(markedBotName).filter((name) => !taken.has(name));
  return free.length ? pick(free) : '';
}
