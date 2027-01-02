// Start of the page with two halves, /couch/. Whoever plays alone on an ordinary screen does not need it.
import { load, prepareHalf, takeWholeScreen } from '../ui/storage.ts';
import { CouchPage } from './couch.ts';
import { readRecord } from './record.ts';

const record = readRecord() ?? { halves: [1, 2], keyboard: 0, pads: {}, isSwapped: false, screen: '' };
const [onlyHalf] = record.halves;

if (record.halves.length === 1 && load('tv') !== '1') {
  // the other player has left meanwhile
  if (onlyHalf === 2) takeWholeScreen();
  location.replace(`/${location.search}${location.hash}`);
} else {
  if (record.halves.length > 1) prepareHalf(2);
  new CouchPage(document.body, { ...record });
  // the first half has taken over the code of an account, which nobody else should see
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
}
