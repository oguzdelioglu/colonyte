// The set-up of a gamepad whose buttons the browser does not know: one part after the other lights up in a drawing, and
// the player presses it on the real pad.
import { PadLearner } from '../../game/pad-learner.ts';
import { PAD_AXES } from '../../game/pad-maps.ts';
import { pads } from '../../game/pads.ts';
import { t } from '../../i18n/index.ts';
import { createElement, rich, setMarkup, setText, setVisible } from '../dom.ts';
import { padGlyph } from '../pad-glyphs.ts';
import { padPicture } from '../pad-picture.ts';
import { actionButton, backButton, closeSheet, heading, sheet } from './sheet.ts';

/** Longest step of time that counts after a pause of the page (s). */
const MAX_STEP = 0.1;
/** The good news stays readable for a moment. */
const CLOSE_AFTER_MS = 1600;

const isStick = (part: string) => (PAD_AXES as readonly string[]).includes(part);

export function padSetUpSheet(onClose: () => void) {
  let learner = new PadLearner();
  /** Name of the pad that is being learned. */
  let id = '';
  let isDone = false;
  let frame = 0;
  let before = performance.now();
  let update = () => {};

  const build = () => {
    const picture = padPicture(pads.kind);
    const task = createElement('p', 'su-task');
    const place = createElement('b', 'su-part', { role: 'status' });
    const bar = createElement('i', 'su-bar');
    const note = createElement('p', 'su-note');
    const reset = actionButton('reset', 'pad.setUpReset', () => {
      pads.setMap(id, null);
      closeSheet();
    });
    update = () => {
      const { part, progress, canStop } = learner;
      picture.light(pads.raw ? part : null);
      bar.style.setProperty('--v', (progress.n / progress.total).toFixed(3));
      setText(place, part && pads.raw ? t(`padPlaces.${part}`) : '');
      setText(task, taskText());
      const words = !isDone && progress.n ? t(canStop ? 'pad.setUpStop' : 'pad.setUpMissing') : '';
      // the drawing shows the places, so the first button is shown by its place as well
      setMarkup(note, rich(words).replace('{first}', padGlyph('south', 'generic')));
      setVisible(reset, !isDone && !progress.n && pads.hasMap(id));
    };
    const taskText = () => {
      if (isDone) return t('pad.setUpDone');
      if (!pads.raw) return t('pad.none');
      return t(isStick(learner.part ?? '') ? 'pad.setUpPush' : 'pad.setUpPress');
    };
    update();
    return [heading('pad.setUpTitle'), picture.root, place, task, bar, note, reset, backButton()];
  };

  const finish = () => {
    isDone = true;
    pads.setMap(id, learner.map);
    setTimeout(() => {
      if (isDone && opened.dialog.isConnected) closeSheet();
    }, CLOSE_AFTER_MS);
  };

  /** Reads the pad in every frame. Another pad begins from the first button. */
  const follow = () => {
    frame = requestAnimationFrame(follow);
    const now = performance.now();
    const dt = Math.min(MAX_STEP, (now - before) / 1000);
    before = now;
    const { raw } = pads;
    if (isDone) return;
    if (raw && raw.id !== id) {
      id = raw.id;
      learner = new PadLearner();
    }
    const news = raw && learner.read(raw, dt);
    if (news === 'stop') {
      closeSheet();
      return;
    }
    if (news && !learner.part) finish();
    update();
  };

  const opened = sheet(
    build,
    () => {
      cancelAnimationFrame(frame);
      pads.capture = null;
      onClose();
    },
    { className: 'set-up-pad' },
  );
  // the presses are only looked at, they do nothing in the window
  pads.capture = () => {};
  follow();
}
