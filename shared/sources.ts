// Where players come from: the platforms the admin page knows, and how to tell them by what a page and a browser say.

export interface Platform {
  name: string;
  /** Hosts of the platform, also with a subdomain in front. */
  hosts?: readonly string[];
  /** Words of a campaign (utm_source) that mean it, besides its key. */
  words?: readonly string[];
  /** The mark that the platform adds to the address of a link. */
  mark?: string;
  /** How the browser inside of its app names itself. */
  app?: RegExp;
}

/** The order counts where two would fit. */
export const PLATFORMS = {
  reddit: {
    name: 'Reddit',
    hosts: ['reddit.com', 'redd.it', 'com.reddit.frontpage'],
    mark: 'rdt_cid',
    app: /Reddit\//,
  },
  youtube: { name: 'YouTube', hosts: ['youtube.com', 'youtu.be', 'com.google.android.youtube'], words: ['yt'] },
  gmail: { name: 'Gmail', hosts: ['mail.google.com', 'com.google.android.gm'] },
  gemini: { name: 'Gemini', hosts: ['gemini.google.com', 'bard.google.com'] },
  google: {
    name: 'Google',
    hosts: ['google.*', 'com.google.android.googlequicksearchbox'],
    mark: 'gclid',
    app: /\bGSA\//,
  },
  bing: { name: 'Bing', hosts: ['bing.com'], mark: 'msclkid' },
  duckduckgo: { name: 'DuckDuckGo', hosts: ['duckduckgo.com'], words: ['ddg'], app: /DuckDuckGo\// },
  yandex: { name: 'Yandex', hosts: ['yandex.*', 'ya.ru'], mark: 'yclid' },
  yahoo: { name: 'Yahoo', hosts: ['yahoo.com', 'yahoo.co.jp'] },
  brave: { name: 'Brave Search', hosts: ['search.brave.com'] },
  ecosia: { name: 'Ecosia', hosts: ['ecosia.org'] },
  baidu: { name: 'Baidu', hosts: ['baidu.com'] },
  instagram: {
    name: 'Instagram',
    hosts: ['instagram.com', 'com.instagram.android'],
    words: ['ig'],
    mark: 'igshid',
    app: /Instagram/,
  },
  messenger: {
    name: 'Messenger',
    hosts: ['messenger.com', 'com.facebook.orca'],
    app: /MessengerForiOS|FB_IAB\/MESSENGER|Orca-Android/,
  },
  threads: { name: 'Threads', hosts: ['threads.net', 'threads.com'], app: /Barcelona/ },
  facebook: {
    name: 'Facebook',
    hosts: ['facebook.com', 'fb.com', 'fb.me', 'com.facebook.katana'],
    words: ['fb'],
    mark: 'fbclid',
    app: /FBAN|FBAV|FB_IAB/,
  },
  x: {
    name: 'X',
    hosts: ['x.com', 'twitter.com', 't.co', 'com.twitter.android'],
    words: ['twitter'],
    mark: 'twclid',
    app: /Twitter/,
  },
  tiktok: {
    name: 'TikTok',
    hosts: ['tiktok.com', 'com.zhiliaoapp.musically'],
    mark: 'ttclid',
    app: /musical_ly|BytedanceWebview|TikTok|trill_/,
  },
  discord: { name: 'Discord', hosts: ['discord.com', 'discord.gg', 'discordapp.com', 'com.discord'], app: /Discord/ },
  whatsapp: { name: 'WhatsApp', hosts: ['whatsapp.com', 'wa.me', 'com.whatsapp'], words: ['wa'], app: /WhatsApp/ },
  telegram: {
    name: 'Telegram',
    hosts: ['telegram.org', 't.me', 'org.telegram.messenger'],
    words: ['tg'],
    app: /Telegram/,
  },
  signal: { name: 'Signal', hosts: ['signal.org', 'org.thoughtcrime.securesms'] },
  slack: { name: 'Slack', hosts: ['slack.com', 'com.slack'], app: /Slack/ },
  line: { name: 'LINE', hosts: ['line.me', 'jp.naver.line.android'], app: /\bLine\// },
  wechat: { name: 'WeChat', hosts: ['wechat.com', 'weixin.qq.com'], app: /MicroMessenger/ },
  linkedin: {
    name: 'LinkedIn',
    hosts: ['linkedin.com', 'lnkd.in', 'com.linkedin.android'],
    mark: 'li_fat_id',
    app: /LinkedInApp/,
  },
  pinterest: { name: 'Pinterest', hosts: ['pinterest.*', 'pin.it'], mark: 'epik', app: /Pinterest/ },
  snapchat: { name: 'Snapchat', hosts: ['snapchat.com'], mark: 'sccid', app: /Snapchat/ },
  twitch: { name: 'Twitch', hosts: ['twitch.tv', 'tv.twitch.android.app'] },
  bluesky: { name: 'Bluesky', hosts: ['bsky.app'], words: ['bsky'] },
  mastodon: { name: 'Mastodon', hosts: ['mastodon.social', 'mastodon.online', 'mstdn.social'] },
  vk: { name: 'VK', hosts: ['vk.com', 'vk.ru'] },
  tumblr: { name: 'Tumblr', hosts: ['tumblr.com'] },
  quora: { name: 'Quora', hosts: ['quora.com'] },
  medium: { name: 'Medium', hosts: ['medium.com'] },
  substack: { name: 'Substack', hosts: ['substack.com'] },
  github: { name: 'GitHub', hosts: ['github.com', 'github.io'] },
  gitlab: { name: 'GitLab', hosts: ['gitlab.com'] },
  hackernews: { name: 'Hacker News', hosts: ['news.ycombinator.com'], words: ['hn'] },
  producthunt: { name: 'Product Hunt', hosts: ['producthunt.com'] },
  stackoverflow: { name: 'Stack Overflow', hosts: ['stackoverflow.com'] },
  itch: { name: 'itch.io', hosts: ['itch.io'] },
  steam: { name: 'Steam', hosts: ['steampowered.com', 'steamcommunity.com'] },
  gamejolt: { name: 'Game Jolt', hosts: ['gamejolt.com'] },
  chatgpt: { name: 'ChatGPT', hosts: ['chatgpt.com', 'chat.openai.com', 'openai.com'] },
  claude: { name: 'Claude', hosts: ['claude.ai'] },
  perplexity: { name: 'Perplexity', hosts: ['perplexity.ai'] },
  outlook: { name: 'Outlook', hosts: ['outlook.live.com', 'outlook.office.com', 'com.microsoft.office.outlook'] },
} as const satisfies Record<string, Platform>;
export type PlatformName = keyof typeof PLATFORMS;

/** Besides the platforms: a friend's link, another website, no page before this one, and visits from before this was noted. */
export const OTHER_SOURCES = ['invite', 'web', 'direct', ''] as const;
export type Source = PlatformName | (typeof OTHER_SOURCES)[number];

/** What a page tells about how it was opened. */
export interface Arrival {
  /** the page before, without query; '' when the browser does not tell */
  referrer: string;
  /** utm_source, utm_medium and utm_campaign of the address */
  campaign: readonly [source: string, medium: string, name: string];
  /** the mark of a platform in the address, see `Platform.mark` */
  mark: string;
  isInvited: boolean;
}
export const NO_ARRIVAL: Arrival = { referrer: '', campaign: ['', '', ''], mark: '', isInvited: false };

const NAMES = Object.keys(PLATFORMS) as PlatformName[];
const platform = (name: PlatformName): Platform => PLATFORMS[name];

function isHostOf(host: string, pattern: string): boolean {
  if (!pattern.endsWith('.*')) return host === pattern || host.endsWith(`.${pattern}`);
  // the platform under the domain of any country
  const name = pattern.slice(0, -2);
  return new RegExp(`(^|\\.)${name}\\.[a-z]{2,3}(\\.[a-z]{2})?$`).test(host);
}

/** The host of a page, or the name of an app on Android. */
export function hostOf(address: string): string {
  try {
    return new URL(address).host.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

const platformOfHost = (host: string) => NAMES.find((name) => platform(name).hosts?.some((one) => isHostOf(host, one)));
function platformOfWord(word: string): PlatformName | undefined {
  const plain = word.trim().toLowerCase();
  if (!plain) return undefined;
  return NAMES.find((name) => name === plain || platform(name).words?.includes(plain)) ?? platformOfHost(plain);
}

/** All marks, for the page that looks for them in its address. */
export const MARKS = NAMES.flatMap((name) => platform(name).mark ?? []);

/** Says a link most clearly comes first: a campaign, the page before, the mark in the address, the browser of an app. */
export function sourceOf({ referrer, campaign, mark, isInvited }: Arrival, userAgent: string): Source {
  const host = hostOf(referrer);
  const found =
    platformOfWord(campaign[0]) ??
    platformOfHost(host) ??
    NAMES.find((name) => platform(name).mark === mark) ??
    NAMES.find((name) => platform(name).app?.test(userAgent));
  if (found) return found;
  if (isInvited) return 'invite';
  return host || campaign[0] ? 'web' : 'direct';
}

const isPlatform = (source: string): source is PlatformName => Object.hasOwn(PLATFORMS, source);
/** The name of a platform; '' for the other sources. */
export const platformName = (source: string) => (isPlatform(source) ? PLATFORMS[source].name : '');
