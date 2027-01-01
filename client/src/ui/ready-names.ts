// A name for a bee, for everyone who does not want to think of one or has no keyboard.
import { readyNames } from '../i18n/index.ts';

/** Another name than the one before. */
export function readyName(before = ''): string {
  const names = readyNames().filter((name) => name !== before);
  return names[Math.floor(Math.random() * names.length)]!;
}
