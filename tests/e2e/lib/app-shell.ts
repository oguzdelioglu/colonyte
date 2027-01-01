// A stand-in for what an app of a store lends to the page, see client/src/platform/shell.ts. It writes down every call, and
// a test can change what it answers.
import type { StoreName } from '../../../shared/page-version.ts';
import { evaluate, type View } from './page.ts';

export interface AppOptions {
  store: StoreName;
  version: string;
  /** Where the game server is. */
  server: string;
  /** An app for a computer has a button that ends it. */
  canQuit?: boolean;
}

/** Runs inside of the page before its own scripts, so it can use nothing from around it. */
function install({ store, version, server, canQuit }: AppOptions) {
  const page = window as any;
  /** What outlives the storage of the page. */
  const KEPT = 'the cloud of the store';
  page.calls = [];
  page.ageOfPlayer = null;
  const note =
    (name: string) =>
    (...values: unknown[]) => {
      page.calls.push([name, ...values]);
    };
  page.colonyteShell = {
    store,
    version,
    server,
    openPage: note('openPage'),
    openStore: note('openStore'),
    ...(canQuit ? { quit: note('quit') } : {}),
    keep: (text: string) => sessionStorage.setItem(KEPT, text),
    recall: async () => sessionStorage.getItem(KEPT),
    vibrate: note('vibrate'),
    achieve: note('achieve'),
    age: async (gate: number) => {
      page.calls.push(['age', gate]);
      return page.ageOfPlayer;
    },
    onBack: (handler: () => boolean) => {
      page.pressBack = handler;
    },
  };
}

/** For `initScript` of a page: it is inside of this app. */
export const insideApp = (options: AppOptions) => `(${install})(${JSON.stringify(options)})`;

/** The values of every call with this name, in the order in which they came. */
export const callsOf = (page: View, name: string) =>
  evaluate<unknown[][]>(page, `calls.filter(([name])=>name===${JSON.stringify(name)}).map(([,...values])=>values)`);

/** Presses the back button of the phone. False: the app would go into the background. */
export const pressBack = (page: View) => evaluate<boolean>(page, 'pressBack()');
