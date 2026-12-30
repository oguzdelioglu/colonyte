// The species of the game: their numbers, animation plans, and loading their models into the renderer.
import type { Quality } from '../../engine/quality.ts';
import { BEE_PLAN, type BodyPlan, HORNET_PLAN } from '../animator.ts';
import { buildBump, buildModel, buildWing } from '../assets.ts';
import { BeeRenderer } from '../renderer.ts';

export const SPECIES = { bee: 0, hornet: 1, queen: 2 } as const;
export const QUEEN_PLAN: BodyPlan = { ...BEE_PLAN, scale: 0.47, stride: 0.3 };
/** Animation plans by species. */
export const PLANS = [BEE_PLAN, HORNET_PLAN, QUEEN_PLAN];

/** Number of hairs of a honey bee in the original scene. */
export const FULL_HAIR = 57000;

/** Detail of the four bee models, from fine to coarse. */
const BEE_DETAIL = [1, 0.5, 0.2, 0.085];
/** The finest level that low quality uses, with its detail. */
const LOW_LEVEL = 2;
const LOW_LEVEL_DETAIL = 0.26;

/** Everything that is loaded besides the models of the honey bee: 3 textures, 3 hornets and 2 queens. */
const OTHER_LOADING_STEPS = 8;
/** For species without pollen: no material has this number. */
const NO_POLLEN = 99;
const POLLEN_MATERIAL = 8;

/** Replaces missing levels by the last one before them, at the start by the first one that exists. */
function fillGaps<T>(levels: (T | null)[]): T[] {
  let last = levels.find((level) => level)!;
  return levels.map((level) => {
    last = level ?? last;
    return last;
  });
}

function startBeeModels(quality: Quality, isLow: boolean) {
  const heroHair = Math.min(1, (quality.heroHair / FULL_HAIR) * 1.0001);
  const finest = isLow ? LOW_LEVEL : 0;
  return BEE_DETAIL.map((detail, level) => {
    if (level < finest) return null;
    return buildModel('bee', {
      q: isLow && level === LOW_LEVEL ? LOW_LEVEL_DETAIL : detail,
      hair: level === finest ? heroHair : 0,
    });
  });
}

/** Builds all models and textures. `max`: number of animals that can be drawn at once. */
export async function loadSpecies(
  quality: Quality,
  onStep: (done: number, total: number) => void,
  max: number,
): Promise<{ renderer: BeeRenderer; bump: Uint8Array[] }> {
  let done = 0;
  const isLow = quality.heroLod > 1;
  const beeModels = startBeeModels(quality, isLow);
  const steps = OTHER_LOADING_STEPS + beeModels.filter(Boolean).length;
  const counted = async <T>(job: Promise<T>): Promise<T> => {
    const result = await job;
    onStep(++done, steps);
    return result;
  };
  const [wingWidth, wingHeight] = quality.wingTex;
  const beeJobs = beeModels.map((job) => (job ? counted(job) : null));
  const [bump, frontWing, hindWing, bees, hornets, queens] = await Promise.all([
    counted(buildBump()),
    counted(buildWing(false, wingWidth, wingHeight)),
    counted(buildWing(true, wingWidth, wingHeight)),
    Promise.all(beeJobs),
    Promise.all([
      counted(buildModel('hornet', { q: isLow ? 0.26 : 0.5, hair: isLow ? 0.4 : 1 })),
      counted(buildModel('hornet', { q: 0.2, hair: 0 })),
      counted(buildModel('hornet', { q: 0.09, hair: 0 })),
    ]),
    Promise.all([
      counted(buildModel('queen', { q: isLow ? 0.2 : 0.4, hair: isLow ? 0.12 : 0.5 })),
      counted(buildModel('queen', { q: 0.1, hair: 0 })),
    ]),
  ]);

  const renderer = new BeeRenderer(max, bump, false, !quality.bump);
  const wings = [frontWing, hindWing];
  const [hornet, hornetFar, hornetFarthest] = hornets;
  const [queen, queenFar] = queens;
  // in the order of SP
  renderer.addSpecies(fillGaps(bees), wings, quality.wingTex, POLLEN_MATERIAL, [1, 1, 1]);
  renderer.addSpecies(
    [hornet, hornet, hornetFar, hornetFarthest],
    wings,
    quality.wingTex,
    NO_POLLEN,
    [1.3, 0.62, 0.22],
    [1.16, 0.96, 0.5],
    [0.12, 0.028, 0.008],
  );
  renderer.addSpecies(
    [queen, queen, queen, queenFar],
    wings,
    quality.wingTex,
    POLLEN_MATERIAL,
    [1, 0.95, 0.85],
    [0.92, 0.95, 0.95],
  );
  return { renderer, bump };
}
