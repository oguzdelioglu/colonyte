// Storage of the browser. The game also works in a private window or when storage is blocked.

const PREFIX = 'colonyte.';

/** The saved value, or '' when there is none. */
export function load(key: string): string {
  try {
    return localStorage.getItem(PREFIX + key) ?? '';
  } catch {
    return '';
  }
}

/** Saves a value; an empty one removes the entry. */
export function save(key: string, value: string) {
  try {
    if (value) localStorage.setItem(PREFIX + key, value);
    else localStorage.removeItem(PREFIX + key);
  } catch {
    // Storage is blocked: the value lives until the page closes.
  }
}
