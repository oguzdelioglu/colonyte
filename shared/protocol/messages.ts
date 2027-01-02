/**
 * Version of the messages between server and page. It rises with everything that an older page would miss. A page of the
 * website then loads itself again. An app of a store cannot do that and plays on, because messages only ever change by
 * addition: see "Older versions" in CONTRIBUTING.md.
 */
export const PROTOCOL = 15;
/**
 * The oldest version that the server still understands. Whoever is older is asked to update. It may only rise when every
 * store has had a newer app for at least 60 days.
 */
export const MIN_PROTOCOL = 14;
/** First byte of every binary message. */
export const Msg = { input: 1, snapshot: 2, flowers: 3, flowerDelta: 4, comb: 5, combDelta: 6 } as const;
