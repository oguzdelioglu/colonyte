// The map of the meadow, drawn from the world itself.
import { WORLD_HALF } from '../../../../shared/constants.ts';
import { AREAS, dewSpots, GROUNDS } from '../../../../shared/wild.ts';
import { FLOWERS, HIVE, NEST, POND, World } from '../../../../shared/world.ts';
import { ICON_PATHS, type IconName } from '../../ui/dom.ts';
import type { Text } from './text.ts';

/** Zones with an article of their own: every area but the hive tree and the open meadow. */
export const ZONES_ON_MAP = 8;
const SCALE = 0.25;
const PINE_RADIUS = 11;
const TREE_RADIUS = 17;
/** Moves the names of the crowded first and last zone away from the pins. */
const LABEL_OFFSET: Readonly<Record<number, number>> = { 0: 62, 7: -72 };
const DEFAULT_LABEL_OFFSET = 5;
/** Large flowers are drawn one by one; of the small ones every second is enough. */
const LARGE_FLOWERS = new Set(['sunflower', 'geranium']);

let cachedWorld: World | null = null;
function world(): World {
  cachedWorld ??= new World();
  return cachedWorld;
}

const toMap = (coordinate: number) => Number(((coordinate + WORLD_HALF) * SCALE).toFixed(1));
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const circle = (x: number, z: number, radius: number, className = '') =>
  `<circle${className ? ` class="${className}"` : ''} cx="${toMap(x)}" cy="${toMap(z)}" r="${radius}"/>`;

const flowerDots = () =>
  FLOWERS.map((species, index) => {
    const dots = world()
      .flowers.filter((flower) => flower.species === index && (flower.id % 2 === 0 || LARGE_FLOWERS.has(species.key)))
      .map((flower) => `M${toMap(flower.x)} ${toMap(flower.z)}h0`)
      .join('');
    return `<path class="f-${species.key}" d="${dots}"/>`;
  }).join('');

const zoneLinks = (text: Text) =>
  AREAS.slice(0, ZONES_ON_MAP)
    .map((area, zone) => {
      const y = toMap(area.z) + (LABEL_OFFSET[zone] ?? DEFAULT_LABEL_OFFSET);
      const label = `<text x="${toMap(area.x)}" y="${y}">${text.zone(zone)}</text>`;
      return `<a href="#zone-${zone}" class="za r${GROUNDS[zone]!.risk}">${circle(area.x, area.z, area.r * SCALE)}${label}</a>`;
    })
    .join('');

function pin(x: number, z: number, icon: IconName, label: string): string {
  const hexagon = '<path class="hx" d="M0-15 13-7.500v15L0 15-13 7.500v-15z"/>';
  const symbol = `<g transform="translate(-9 -9) scale(.75)"><path fill-rule="evenodd" d="${ICON_PATHS[icon]}"/></g>`;
  return `<g class="pin" transform="translate(${toMap(x)} ${toMap(z)})">${hexagon}${symbol}<text y="26">${label}</text></g>`;
}

export function map(text: Text): string {
  const { g, t } = text;
  const { trees, webs } = world();
  const honeydew = dewSpots(world());
  const layers = [
    '<rect class="bg" width="1000" height="1000" rx="18"/>',
    `<g class="trees">${trees.map((tree) => circle(tree.x, tree.z, tree.pine ? PINE_RADIUS : TREE_RADIUS)).join('')}</g>`,
    circle(POND.x, POND.z, POND.r * SCALE, 'pond'),
    `<g class="fl">${flowerDots()}</g>`,
    zoneLinks(text),
    `<g class="webs">${webs.map((web) => circle(web.x, web.z, 4)).join('')}</g>`,
    pin(HIVE.x, HIVE.z, 'home', t('status.hive')),
    pin(NEST.x, NEST.z, 'hornet', t('status.nest')),
    pin(average(honeydew.map((spot) => spot.x)), average(honeydew.map((spot) => spot.z)), 'drop', g('map.honeydew')),
    `<g class="north"><path d="M950 28l9 24-9-6-9 6z"/><text x="950" y="70">${g('map.north')}</text></g>`,
  ];
  const svg = `<svg viewBox="0 0 1000 1000" role="img" aria-label="${g('map.alt')}">${layers.join('')}</svg>`;
  return `<figure class="map wide">${svg}\n<figcaption>${g('map.caption')}</figcaption></figure>`;
}
