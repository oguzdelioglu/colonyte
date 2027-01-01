// A name for a bee or for a family, for everyone who does not want to think of one or has no keyboard.
import { readyFamilyNames, readyNames } from '../i18n/index.ts';

/** Another one than before. */
function pick(all: readonly string[], before: string): string {
  const names = all.filter((name) => name !== before);
  return names[Math.floor(Math.random() * names.length)]!;
}

export const readyName = (before = '') => pick(readyNames(), before);
export const readyFamilyName = (before = '') => pick(readyFamilyNames(), before);
