const TIME_DIGITS = 12;

/** A random UUID of version 7. It begins with the time, as PostHog expects it from the number of a session. */
export function timeOrderedId(now = Date.now(), random = crypto.randomUUID()): string {
  const time = now.toString(16).padStart(TIME_DIGITS, '0');
  // the random part starts after the version digit: xxxxxxxx-xxxx-4[xxx-xxxx-xxxxxxxxxxxx]
  return `${time.slice(0, 8)}-${time.slice(8)}-7${random.slice(15)}`;
}
