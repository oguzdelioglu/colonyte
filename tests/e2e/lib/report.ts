// Steps, checks and the end of a browser test, printed the same way by all of them.
import { describeGame, type View } from './page.ts';

const EXIT_FAILED = 1;
const EXIT_TIMED_OUT = 2;
/** The longest tests take one and a half minutes, and more on a computer that has other work to do. */
const LONGEST_TEST_MS = 240_000;

const secondsSince = (start: number) => (Date.now() - start) / 1000;

/** Ends the process when the test hangs. */
export function limitTime() {
  setTimeout(() => {
    console.log('TIMED OUT');
    process.exit(EXIT_TIMED_OUT);
  }, LONGEST_TEST_MS).unref();
}

export class Report {
  private failures = 0;
  private readonly startedAt = Date.now();

  /** Something has failed: steps that build on it need not run. */
  get hasFailures() {
    return this.failures > 0;
  }

  /** Runs one step. A failure is printed, with the state of the game in the given pages, and the test goes on. */
  async step(name: string, action: () => Promise<void>, pages: () => (View | undefined)[] = () => []) {
    const stepStartedAt = Date.now();
    try {
      await action();
      console.log(`✔ ${name} (${secondsSince(stepStartedAt).toFixed(1)} s)`);
    } catch (error) {
      this.failures++;
      const message = String((error as Error).message);
      console.log(`✖ ${name}: ${message.split('\n').slice(0, 4).join(' | ')}`);
      for (const page of pages()) if (page) console.log('   state', await describeGame(page));
    }
  }

  /** Steps that build on each other: after a failure the later ones do not run. */
  story(name: string, pages: () => (View | undefined)[] = () => []) {
    let hasFailed = false;
    return async (what: string, action: () => Promise<void>) => {
      if (hasFailed) return;
      hasFailed = true;
      const run = async () => {
        await action();
        hasFailed = false;
      };
      await this.step(`${name}: ${what}`, run, pages);
    };
  }

  /** Prints the outcome of a single check. */
  check(name: string, passed: boolean, detail: unknown = '') {
    if (!passed) this.failures++;
    console.log(passed ? '✔' : '✖', name, detail);
  }

  /** The last check of every test: nothing unexpected in the console of the browser. */
  checkConsole(errors: string[]) {
    this.check('no errors in the console', errors.length === 0, errors.slice(0, 5).join('\n'));
  }

  /** Prints the result and ends the process. */
  finish(): never {
    const result = this.failures ? `${this.failures} failed` : 'PASSED';
    console.log(`${result} (${secondsSince(this.startedAt).toFixed(0)} s)`);
    process.exit(this.failures ? EXIT_FAILED : 0);
  }
}
