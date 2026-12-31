export const SITE = 'colonyte.com';

/** The address without the invitation code of a friend. The marks of a campaign stay. */
export function countedAddress(href: string): string {
  const url = new URL(href);
  for (const name of [...url.searchParams.keys()]) if (!name.startsWith('utm_')) url.searchParams.delete(name);
  url.hash = '';
  return url.href;
}

/** The page that led here, '' when it is unknown. */
export const countedReferrer = () => (document.referrer ? countedAddress(document.referrer) : '');
