// How this visit began: the page before, a campaign or the link of a friend. Kept as long as the tab is open, because a
// reload and the way from the guide to the game would hide it. Only our own server gets it, with the connection.
import { type Arrival, hostOf, MARKS, NO_ARRIVAL } from '../../../shared/sources.ts';

const KEY = 'colonyte.arrival';
const CAMPAIGN = ['utm_source', 'utm_medium', 'utm_campaign'] as const;
const MAX_LENGTH = 200;

function readAddress(): Arrival | null {
  const parameters = new URLSearchParams(location.search);
  const [source, medium, name] = CAMPAIGN.map((key) => (parameters.get(key) ?? '').slice(0, MAX_LENGTH));
  const isFromOutside = !!document.referrer && hostOf(document.referrer) !== hostOf(location.href);
  const arrival: Arrival = {
    // the query can hold what somebody has searched for: it stays here
    referrer: isFromOutside ? document.referrer.split(/[?#]/)[0]!.slice(0, MAX_LENGTH) : '',
    campaign: [source!, medium!, name!],
    mark: MARKS.find((mark) => parameters.has(mark)) ?? '',
    isInvited: parameters.has('with'),
  };
  return isFromOutside || arrival.campaign[0] || arrival.mark || arrival.isInvited ? arrival : null;
}

function load(): Arrival | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

/** Notes the beginning of the visit, once per page. */
export function noteArrival(): Arrival {
  const arrival = readAddress() ?? load() ?? NO_ARRIVAL;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(arrival));
  } catch {
    // without storage only the first page knows it
  }
  return arrival;
}

/** The same as the query of the connection to the server. Empty values are left out. */
export function arrivalQuery({ referrer, campaign, mark, isInvited }: Arrival): string {
  const values = { r: referrer, s: campaign[0], m: campaign[1], c: campaign[2], k: mark, w: isInvited ? '1' : '' };
  const query = new URLSearchParams(Object.entries(values).filter(([, value]) => value)).toString();
  return query && `?${query}`;
}
