// The link for a friend with a QR code. A phone opens its share menu, a computer copies the link.
import type { Session } from '../../game/session.ts';
import { type MessageKey, t } from '../../i18n/index.ts';
import { countMilestone } from '../../usage/analytics.ts';
import { createElement, setText, usesTouch } from '../dom.ts';
import { qrSvg } from '../qr.ts';
import { copyText } from './clipboard.ts';
import { backButton, heading, paragraph, rebuildSheet, sheet } from './sheet.ts';

interface InviteLink {
  url: string;
  /** Which network the link is for; not needed for a public address. */
  network?: MessageKey;
}
/** An address of this computer, from the server. */
interface ServerAddress {
  net: string;
  url: string;
}

/** Nobody else can open a link to these hosts. */
const LOCAL_HOST = /^(localhost|127\.|\[?::1)/;

async function share(url: string) {
  try {
    await navigator.share({ title: 'COLONYTE', text: t('menu.tagline'), url });
  } catch {
    // The player closed the menu.
  }
}

function createLink({ url, network }: InviteLink, canShare: boolean): HTMLElement {
  const code = createElement('div', 'qr');
  code.innerHTML = qrSvg(url);
  const field: HTMLInputElement = createElement('input', 'inp', {
    readonly: true,
    value: url,
    'aria-label': t(network ?? 'pause.invite'),
    onfocus: () => field.select(),
  });
  const send = async () => {
    if (canShare) await share(url);
    else setText(button, (await copyText(url)) ? t('pause.linkCopied') : url);
    countMilestone('invite_shared', {});
  };
  const button: HTMLButtonElement = createElement(
    'button',
    'btn go',
    { type: 'button', onclick: send },
    t(canShare ? 'pause.share' : 'pause.copyLink'),
  );
  const networkName = network ? createElement('span', '', {}, t(network)) : null;
  return createElement('div', 'invite', {}, code, createElement('div', '', {}, networkName, field, button));
}

/** The addresses under which other devices reach this server. */
async function loadNetworkLinks(invite: string): Promise<InviteLink[]> {
  const response = await fetch('/api/addr');
  const addresses = (await response.json()) as ServerAddress[];
  return addresses.map(({ net, url }) => ({
    url: `${url}/?with=${invite}`,
    network: net === 'tailscale' ? 'pause.inviteTailnet' : 'pause.inviteLan',
  }));
}

export function inviteSheet(session: Session, onClose: () => void) {
  const canShare = usesTouch() && 'share' in navigator;
  let links: InviteLink[] = [{ url: session.invite }];
  const opened = sheet(
    () => [
      heading('pause.invite'),
      paragraph('pause.inviteNote'),
      ...links.map((link) => createLink(link, canShare)),
      backButton(),
    ],
    onClose,
  );
  if (!LOCAL_HOST.test(location.hostname)) return;
  loadNetworkLinks(session.inv)
    .then((found) => {
      if (!found.length) return;
      links = found;
      rebuildSheet(opened);
    })
    .catch(() => {
      // Without an answer the local link stays.
    });
}
