// The bees of each view with their names.
import { ACT_NAMES, Act, Mode } from '../../../shared/actions.ts';
import { type Actor, type Crew, SPECIES } from '../bee/crew.ts';
import { type Path, type Settings, View } from './settings.ts';

/** A bee of the studio and what it does. */
export interface Cell {
  a: Actor;
  act: number;
  mode: number;
  x: number;
  z: number;
  name: string;
  path: Path;
  seed: number;
}

export type ActName = (typeof ACT_NAMES)[number];

/** Names of the actions on the page. */
export const ACTION_TITLES: Partial<Record<ActName, string>> = {
  none: 'Resting',
  drink: 'Drinking nectar',
  pollen: 'Collecting pollen',
  pack: 'Packing pollen',
  groom: 'Grooming',
  sting: 'Stinging',
  bite: 'Biting',
  waggle: 'Waggle dance',
  fan: 'Fanning',
  shiver: 'Shivering for warmth',
  feed: 'Feeding mouth to mouth',
  build: 'Building comb',
  clean: 'Cleaning a cell',
  emerge: 'Leaving the cell',
  guard: 'Guarding',
  struggle: 'Struggling',
  carry: 'Carrying',
  sleep: 'Sleeping',
  nurse: 'Feeding a larva',
  lay: 'Laying an egg',
  danceTurn: 'Turn of the dance',
  sniff: 'Sniffing',
  hawk: 'Hovering in ambush',
};

/** These look like another action or need another surrounding. */
const NOT_IN_GALLERY: ActName[] = ['none', 'danceTurn', 'nurse', 'hawk'];
const GALLERY_COLUMNS = 6;
const COLUMN_WIDTH = 3.4;
const ROW_HEIGHT = 3.1;

interface Movement {
  name: string;
  act: number;
  mode: number;
  path: Path;
}

/** Movement mode in which the gallery shows an action. */
function galleryMode(action: ActName): number {
  if (action === 'struggle') return Mode.held;
  return action === 'sting' ? Mode.fly : Mode.walk;
}

const galleryMovements = (): Movement[] => [
  { name: 'Hovering', act: 0, mode: Mode.fly, path: 'none' },
  { name: 'Cruising', act: 0, mode: Mode.fly, path: 'eight' },
  { name: 'Walking', act: 0, mode: Mode.walk, path: 'walk' },
  ...ACT_NAMES.filter((action) => !NOT_IN_GALLERY.includes(action)).map(
    (action): Movement => ({
      name: ACTION_TITLES[action] ?? '',
      act: Act[action],
      mode: galleryMode(action),
      path: 'none',
    }),
  ),
  { name: 'Wounded', act: 0, mode: Mode.down, path: 'none' },
  { name: 'Dead', act: 0, mode: Mode.dead, path: 'none' },
  { name: 'Heat ball', act: 0, mode: Mode.cling, path: 'none' },
  { name: 'Wrestling', act: 0, mode: Mode.grapple, path: 'none' },
];

function single(crew: Crew, { sp, act, mode, path }: Settings): Cell[] {
  const cells: Cell[] = [{ a: crew.actor(sp, 1), act, mode, x: 0, z: 0, name: '', path, seed: 1 }];
  // the partner that takes the food
  if (act === Act.feed)
    cells.push({
      a: crew.actor(SPECIES.bee, 5),
      act: Act.drink,
      mode,
      x: -1.86,
      z: 0,
      name: '',
      path: 'none',
      seed: 5,
    });
  return cells;
}

const gallery = (crew: Crew, { sp }: Settings): Cell[] =>
  galleryMovements().map((movement, i) => ({
    ...movement,
    a: crew.actor(sp, i + 1),
    x: ((i % GALLERY_COLUMNS) - 2.5) * COLUMN_WIDTH,
    z: (Math.floor(i / GALLERY_COLUMNS) - 1.5) * ROW_HEIGHT,
    seed: i + 1,
  }));

/** Every third animal walks and every ninth is a hornet. */
const crowd = (crew: Crew, { count }: Settings): Cell[] =>
  Array.from({ length: count }, (_, i): Cell => {
    const walks = i % 3 === 2;
    const seed = i * 1.37 + 0.5;
    return {
      a: crew.actor(i % 9 === 8 ? SPECIES.hornet : SPECIES.bee, seed),
      act: 0,
      mode: walks ? Mode.walk : Mode.fly,
      x: 0,
      z: 0,
      name: '',
      path: walks ? 'walk' : 'roam',
      seed,
    };
  });

export function castFor(crew: Crew, settings: Settings): Cell[] {
  if (settings.view === View.single) return single(crew, settings);
  return settings.view === View.gallery ? gallery(crew, settings) : crowd(crew, settings);
}
