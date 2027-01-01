// Deletes an account from the page, without the game: one that is open in this browser, or another one with its code. The
// page brings all texts (see page/erase.ts), so this file knows no language.
import type { EraseAnswer } from '../../../shared/people.ts';
import { forgetKey, restoreKeys } from '../net/account-keys.ts';
import { allKeys, forgetPerson, knownPeople } from '../ui/people.ts';
import { loadOf } from '../ui/storage.ts';

const PATH = '/api/erase';
const PATIENCE_MS = 8000;
const TOO_MANY = 429;

/** What opens an account. */
type Opener = { token: string } | { code: string };
type Problem = 'wrong' | 'many' | 'offline';
type Found = Exclude<EraseAnswer, { done: 1 }>;

/** An account that is open in this browser. */
interface OwnAccount {
  token: string;
  isChild: boolean;
  /** Takes it out of the browser once it is deleted. */
  forget(): void;
}

/** Asks whose account it is; with `sure` the server deletes it. */
async function request(body: Opener & { sure?: 1 }): Promise<EraseAnswer | Problem> {
  try {
    const response = await fetch(PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    if (response.ok) return (await response.json()) as EraseAnswer;
    if (response.status === TOO_MANY) return 'many';
    return response.status < 500 ? 'wrong' : 'offline';
  } catch {
    return 'offline';
  }
}

/** The accounts of everybody who plays here. When the storage is empty, the cookie may still know them. */
async function findOwnAccounts(): Promise<OwnAccount[]> {
  const people = knownPeople().filter(({ id }) => loadOf(id, 'token'));
  if (people.length) {
    return people.map(({ id, isChild }) => {
      const token = loadOf(id, 'token');
      const forget = () => {
        forgetPerson(id);
        void forgetKey(token, allKeys());
      };
      return { token, isChild, forget };
    });
  }
  const holders = await restoreKeys();
  return holders.map(({ key, child }) => {
    const others = holders.map((holder) => holder.key).filter((other) => other !== key);
    return { token: key, isChild: child === 1, forget: () => void forgetKey(key, others) };
  });
}

export function startErasing(root: HTMLElement) {
  const find = <Part extends HTMLElement>(selector: string) => root.querySelector<Part>(selector)!;
  const accounts = find('#accounts');
  const answer = find('#answer');
  const input = find<HTMLInputElement>('#code');
  const say = (name: Problem | 'done', who = '') => {
    answer.textContent = root.dataset[name]!.replace('{name}', who);
    answer.className = name === 'done' ? 'good' : 'bad';
  };
  const silence = () => {
    answer.textContent = '';
  };
  const showCount = () => {
    find('#open').hidden = !accounts.childElementCount;
    find('#none').hidden = !!accounts.childElementCount;
  };

  /** One line with a button. The first press asks, the second one deletes. */
  function addAccount({ name, level, lives }: Found, opener: Opener, isChild: boolean, forget: () => void) {
    const row = find<HTMLTemplateElement>('#account').content.cloneNode(true) as DocumentFragment;
    const line = row.querySelector('li')!;
    const about = row.querySelector('small')!;
    const button = row.querySelector('button')!;
    row.querySelector('b')!.textContent = name;
    about.textContent = isChild
      ? about.dataset.child!
      : about.dataset.about!.replace('{level}', String(level)).replace('{life}', String(lives));
    if (isChild) button.remove();

    const label = button.textContent!;
    const erase = async () => {
      button.disabled = true;
      const result = await request({ ...opener, sure: 1 });
      button.disabled = false;
      button.textContent = label;
      if (typeof result === 'string') return say(result);
      forget();
      line.remove();
      showCount();
      say('done', name);
    };
    button.addEventListener('click', () => {
      silence();
      if (button.textContent !== label) return void erase();
      button.textContent = root.dataset.sure!;
    });
    accounts.append(row);
    showCount();
  }

  async function showOwnAccounts() {
    for (const { token, isChild, forget } of await findOwnAccounts()) {
      const result = await request({ token });
      // an account that is gone already is not worth a line
      if (result === 'offline') say(result);
      else if (typeof result !== 'string' && 'name' in result) addAccount(result, { token }, isChild, forget);
    }
    showCount();
    root.hidden = false;
  }

  find<HTMLFormElement>('#by-code').addEventListener('submit', async (event) => {
    event.preventDefault();
    silence();
    const code = input.value.trim();
    const result = await request({ code });
    if (typeof result === 'string') return say(result);
    if (!('name' in result)) return;
    input.value = '';
    addAccount(result, { code }, false, () => {});
  });
  void showOwnAccounts();
}
