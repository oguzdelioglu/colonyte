// What a page says about itself in the address of its connection: which version of the messages it knows, and which app of a
// store shows it. A page of the website names no app, and one from before these values says nothing at all.

/** The stores that have an app of the game, with their names. See client/src/platform/shell.ts. */
export const STORES = { steam: 'Steam', ios: 'App Store', android: 'Google Play' } as const;
export type StoreName = keyof typeof STORES;

export interface PageVersion {
  /** See PROTOCOL in shared/protocol/messages.ts; 0: not told. */
  protocol: number;
  /** '' on the website. */
  store: StoreName | '';
  /** Version of the app as its store shows it, '' on the website. */
  app: string;
}

const MAX_PROTOCOL = 0xffff;
const APP_VERSION = /^[\w.-]{1,20}$/;
const isStore = (name: string): name is StoreName => Object.hasOwn(STORES, name);

/** The values for the address. */
export const describeVersion = ({ protocol, store, app }: PageVersion): Record<string, string> => ({
  v: String(protocol),
  ...(store ? { a: store, n: app } : {}),
});

/** Anybody can write anything into an address: what makes no sense counts as not told. */
export function readVersion(values: URLSearchParams): PageVersion {
  const protocol = Number(values.get('v') ?? 0);
  const store = values.get('a') ?? '';
  const app = values.get('n') ?? '';
  return {
    protocol: Number.isInteger(protocol) && protocol > 0 && protocol <= MAX_PROTOCOL ? protocol : 0,
    store: isStore(store) ? store : '',
    app: isStore(store) && APP_VERSION.test(app) ? app : '',
  };
}
