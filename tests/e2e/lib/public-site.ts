// Tests that need the game under the name of the public site, because only there visits are counted. Nothing leaves this
// computer: the name leads to the server of the test, and every other name leads nowhere.
import type { BrowserContext, Route } from 'playwright-core';

export const SITE = 'colonyte.com';
/** An argument for Chrome. Requests of a page that is closing slip past the stand-ins, so the names are changed as well. */
export const SITE_IS_HERE = `--host-resolver-rules=MAP ${SITE} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`;

/** Our own server passes these on to PostHog. */
const MILESTONES = /\/api\/milestone$/;

export interface PosthogEvent {
  event: string;
  distinct_id: string;
  properties: Record<string, unknown>;
}

/** Answers for the server, and returns the events that the pages send from now on. */
export async function catchMilestones(context: BrowserContext): Promise<PosthogEvent[]> {
  const events: PosthogEvent[] = [];
  await context.route(MILESTONES, (route: Route) => {
    events.push(JSON.parse(route.request().postData()!));
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  return events;
}
