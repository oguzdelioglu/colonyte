// The bee studio: all movements, levels of detail and a crowd on one page. With ?golden it draws the comparison with
// the original scene. `window.ready` tells scripts that the page can be used.
import { startGolden } from './studio/golden.ts';
import { element, parameters } from './studio/page.ts';
import { startStudio } from './studio/start.ts';

const start = parameters.has('golden') ? startGolden : startStudio;
start().then(
  () => {
    Object.assign(window, { ready: true });
  },
  (error) => {
    console.error(error);
    element('load').textContent = String(error);
  },
);
