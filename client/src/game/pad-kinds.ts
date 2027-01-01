// Which kind of gamepad it is. The browsers tell a name with the numbers of maker and product, each in its own way.

/** How the buttons are labelled. Generic: the four round buttons are shown by their place. */
export type PadKind = 'xbox' | 'playstation' | 'switch' | 'generic';
export const PAD_KINDS: readonly PadKind[] = ['xbox', 'playstation', 'switch', 'generic'];

const MAKERS: Record<string, PadKind> = { '054c': 'playstation', '045e': 'xbox', '057e': 'switch', '28de': 'xbox' };
/** "Vendor: 054c" in Chrome, "054c-0ce6-…" in Firefox and Safari. */
const MAKER = /vendor:\s*([0-9a-f]{4})|^([0-9a-f]{3,4})-[0-9a-f]{3,4}-/i;
const WORDS: readonly (readonly [RegExp, PadKind])[] = [
  [/dualshock|dualsense|playstation|\bps[345]\b/i, 'playstation'],
  [/xbox|xinput|x-box|steam/i, 'xbox'],
  [/nintendo|switch|joy-?con|pro controller/i, 'switch'],
];

export function padKind(id: string): PadKind {
  const match = MAKER.exec(id);
  const maker = (match?.[1] ?? match?.[2] ?? '').toLowerCase().padStart(4, '0');
  return MAKERS[maker] ?? WORDS.find(([words]) => words.test(id))?.[1] ?? 'generic';
}

/** The name without numbers and technical notes. */
export function padName(id: string): string {
  const name = id
    .replace(/^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/i, '')
    .replace(/\((standard gamepad|vendor|xinput)[^)]*\)/gi, '')
    .replace(/\s*extended gamepad$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return name || 'Gamepad';
}
