// E-mails with a code. They go out through resend.com. There is no link in them: whoever gets one by mistake can do
// nothing wrong with it.
import { CODE_MINUTES, MAILS_FOR_NEW, MAILS_PER_DAY, MAX_ADDRESS_LENGTH } from '../../shared/login.ts';
import type { Store } from '../persist.ts';
import { ask } from './http.ts';
import { addressAt, type LoginSettings } from './settings.ts';

const SEND = 'https://api.resend.com/emails';
/**
 * One mailbox cannot be flooded: so many e-mails within an hour and a day. From one network there are fewer, so that
 * somebody else cannot use them all up.
 */
const MAX_PER_MAILBOX = { hour: 6, day: 10 };
const MAX_FROM_NETWORK = { hour: 3, day: 6 };
const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;
const COUNT_KEY = 'loginMails';

/** A plain address. Everything else, like several ones or a name, is refused. */
const ADDRESS = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z][a-z0-9-]*[a-z0-9]$/;

/** The address in the form in which it always is the same, or ''. */
export function readAddress(typed: unknown): string {
  const address = typeof typed === 'string' ? typed.trim().toLowerCase() : '';
  return address.length <= MAX_ADDRESS_LENGTH && ADDRESS.test(address) && !address.includes('..') ? address : '';
}

/** Different addresses often lead to one mailbox. Only for counting: the address of a login stays as it was typed. */
export function mailboxOf(address: string): string {
  const [name = '', host = ''] = address.split('@');
  const bare = name.split('+')[0]!;
  return /^(gmail|googlemail)\.com$/.test(host) ? `${bare.replaceAll('.', '')}@gmail.com` : `${bare}@${host}`;
}

const TEXTS = {
  en: {
    subject: (code: string) => `${code} is your COLONYTE code`,
    lead: 'Your code for signing in to COLONYTE:',
    note: `It works for ${CODE_MINUTES} minutes. Never pass it on: nobody from the game will ask you for it.`,
    other: 'If you did not ask for it, you can ignore this e-mail.',
  },
  tr: {
    subject: (code: string) => `COLONYTE kodun: ${code}`,
    lead: 'COLONYTE giriş kodun:',
    note: `${CODE_MINUTES} dakika geçerlidir. Kimseye verme: oyundan hiç kimse senden bu kodu istemez.`,
    other: 'Bu kodu sen istemediysen e-postayı dikkate alma.',
  },
};

/** With plain styles: programs for e-mails understand no others. */
function pageOf(code: string, { lead, note, other }: (typeof TEXTS)['en'], lang: string) {
  const line = (text: string, style: string) => `<p style="margin:0 0 16px;${style}">${text}</p>`;
  return `<!doctype html><html lang="${lang}"><body style="margin:0;padding:32px 16px;background:#14100a;color:#f6ecd8;font:16px/1.5 system-ui,sans-serif"><div style="max-width:420px;margin:0 auto">${[
    line('COLONYTE', 'color:#ffc24a;font-weight:700;letter-spacing:.2em'),
    line(lead, ''),
    line(code, 'font-size:36px;font-weight:700;letter-spacing:.25em;color:#ffc24a'),
    line(note, ''),
    line(other, 'color:#b9aa8c;font-size:14px'),
  ].join('')}</div></body></html>`;
}

interface DayCount {
  day: number;
  count: number;
}

export class Mailer {
  private readonly settings: LoginSettings;
  private readonly account: { key: string; from: string };
  private readonly store: Store;
  /** When each mailbox has got its e-mails and from which network, by digest. Only in memory. */
  private readonly sent = new Map<string, { at: number; network: string }[]>();

  constructor(settings: LoginSettings, account: { key: string; from: string }, store: Store) {
    this.settings = settings;
    this.account = account;
    this.store = store;
  }

  /** E-mails of today, by the clock of the provider. */
  get today(): number {
    const count = this.store.world<DayCount>(COUNT_KEY);
    return count?.day === today() ? count.count : 0;
  }
  get isUsedUp() {
    return this.today >= MAILS_PER_DAY;
  }
  /** What is left belongs to those who have a login with their address already. */
  get isScarce() {
    return this.today >= MAILS_FOR_NEW;
  }

  /** Whether this mailbox can get one more now. If so, it counts. `digest`: of the mailbox. */
  allows(digest: string, network: string): boolean {
    const all = this.sent.get(digest) ?? [];
    const isWithin = (mails: typeof all, { hour, day }: typeof MAX_PER_MAILBOX) => {
      const since = (ms: number) => mails.filter(({ at }) => Date.now() - at < ms).length;
      return since(HOUR_MS) < hour && since(DAY_MS) < day;
    };
    const own = all.filter((mail) => mail.network === network);
    if (!isWithin(all, MAX_PER_MAILBOX) || !isWithin(own, MAX_FROM_NETWORK)) return false;
    this.sent.set(digest, [...all, { at: Date.now(), network }]);
    return true;
  }

  /** `id`: the same for the same e-mail, so that it cannot go out twice. Returns whether it is on its way. */
  async send(address: string, code: string, lang: 'en' | 'tr', id: string): Promise<boolean> {
    this.store.setWorld(COUNT_KEY, { day: today(), count: this.today + 1 });
    const texts = TEXTS[lang];
    const { status } = await ask(addressAt(this.settings, SEND), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.account.key}`,
        'content-type': 'application/json',
        'idempotency-key': id,
      },
      body: JSON.stringify({
        from: this.account.from,
        to: [address],
        subject: texts.subject(code),
        text: [texts.lead, code, texts.note, texts.other].join('\n\n'),
        html: pageOf(code, texts, lang),
      }),
    });
    return status >= 200 && status < 300;
  }

  tidy() {
    for (const [digest, mails] of this.sent) {
      const recent = mails.filter(({ at }) => Date.now() - at < DAY_MS);
      if (recent.length) this.sent.set(digest, recent);
      else this.sent.delete(digest);
    }
  }
}

const today = () => Math.floor(Date.now() / DAY_MS);
