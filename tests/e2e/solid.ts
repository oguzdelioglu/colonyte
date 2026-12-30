// The visible surface must be the solid surface. Looks at every body from around it (and from inside the hollows) and
// compares the depth on the screen with a ray against the shared collision surface. This finds invisible walls, bodies
// that can be flown through and shifted surfaces. A second check finds visible bodies that culling leaves out.
// node tests/e2e/solid.ts [type ...]   types: a kind of body such as stone or tree, hive, "hive entrance", nest, ground,
// culling   DETAILS=1: also prints examples of small discrepancies   Q=low|mid|high: quality of the graphics
import { launch } from '../../scripts/browser.ts';
import { offsetFor, stage } from '../../scripts/stage.ts';
import { PAGE_IS_READY } from './lib/conditions.ts';
import { waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { openPage } from './lib/test-game.ts';
import { installProbe, type SolidProbe } from './solid/probe.ts';
import type { CullingMistake, Discrepancy, SurfaceResult } from './solid/types.ts';
import { cullingViews, surfaceViews } from './solid/viewpoints.ts';

const PICTURE = { width: 384, height: 240 };
/** Largest share of samples with a discrepancy for one type. */
const MAX_DISCREPANCY_SHARE = 0.12;

const wantedTypes = process.argv.slice(2);
const isWanted = (type: string) => !wantedTypes.length || wantedTypes.includes(type);
const showsDetails = !!process.env.DETAILS;

function describeDiscrepancy({ error, body, visibleDistance, solidDistance, from, to }: Discrepancy) {
  const problem = error > 0 ? 'invisible obstacle' : 'can be flown through';
  return `${problem} ${body}: visible at ${visibleDistance}, solid at ${solidDistance}  camera ${from} → ${to}`;
}

function reportSurface(report: Report, result: SurfaceResult) {
  const passed = result.discrepancyShare <= MAX_DISCREPANCY_SHARE;
  const columns = [
    String(result.views).padStart(5),
    String(result.samples).padStart(7),
    String(result.medianError).padStart(6),
    String(result.highError).padStart(5),
    `${(result.discrepancyShare * 100).toFixed(1)} %`.padStart(8),
  ];
  report.check(result.type.padEnd(16), passed, columns.join(' '));
  if (!passed || showsDetails)
    for (const example of result.examples) console.log(`     ${describeDiscrepancy(example)}`);
}

function reportCulling(report: Report, viewCount: number, mistakes: CullingMistake[]) {
  report.check('culling'.padEnd(16), !mistakes.length, `${viewCount} views, ${mistakes.length} with a hidden body`);
  for (const { changedPixels, from, to } of mistakes.toSorted((a, b) => b.changedPixels - a.changedPixels).slice(0, 5))
    console.log(`     ${changedPixels} pixels are missing  camera ${from} → ${to}`);
}

limitTime(100);
const report = new Report();
const views = {
  surfaces: [...surfaceViews(isWanted)],
  culling: isWanted('culling') ? [...cullingViews()] : [],
};
const [gameStage, browser] = await Promise.all([stage({ TIME_OFFSET: String(offsetFor(1.3, 0.42)) }), launch()]);
try {
  const { page, errors } = await openPage(browser, PICTURE);
  await page.goto(`${gameStage.url}/?auto=Tester&manual&q=${process.env.Q ?? 'high'}`);
  await waitUntil(page, `${PAGE_IS_READY}&&game.joined&&game.net.self`, 30_000, 'raf');
  await page.evaluate(installProbe, PICTURE);
  // One call without a pause: no message from the server changes the world between two views.
  const { surfaces, mistakes } = await page.evaluate(({ surfaces, culling }) => {
    const probe: SolidProbe = (window as any).solidProbe;
    for (const view of surfaces) probe.compareSurfaces(view);
    for (const view of culling) probe.checkCulling(view);
    return { surfaces: probe.surfaceResults(), mistakes: probe.cullingMistakes() };
  }, views);

  console.log(`  ${'type'.padEnd(16)} views samples median  90 % discrepancies`);
  for (const result of surfaces.toSorted((a, b) => b.discrepancyShare - a.discrepancyShare))
    reportSurface(report, result);
  if (views.culling.length) reportCulling(report, views.culling.length, mistakes);
  report.checkConsole(errors);
} finally {
  await browser.close();
  await gameStage.close();
}
report.finish();
