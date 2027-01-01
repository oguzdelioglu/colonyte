// Addresses. In a browser everything comes from the same server. An app has the pages with it and only the server is
// somewhere else.
import { shell } from './shell.ts';

/** An address on the game server. Without a path it is the one that players can send to each other. */
export const serverAddress = (path = '') => `${shell?.server ?? location.origin}${path}`;

/** A page of the game itself. An app reads it from its files, where nobody looks into a directory for the page. */
export const pageAddress = (path: string) => (shell ? `${path}index.html` : path);

/** An app shows nothing but the game: links to all other pages open in the browser of the device. */
export function openLinksOutside(page: Document) {
  if (!shell) return;
  const { openPage } = shell;
  page.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
    const address = link?.getAttribute('href') ?? '';
    // a chapter of this page, or a picture that is saved
    if (!address || address.startsWith('#') || link?.hasAttribute('download') || event.defaultPrevented) return;
    event.preventDefault();
    openPage(new URL(address, serverAddress('/')).href);
  });
}
