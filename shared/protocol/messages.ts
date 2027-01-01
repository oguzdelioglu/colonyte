/** Version of the binary format. Server and client only play together with the same one. */
export const PROTOCOL = 13;
/** First byte of every binary message. */
export const Msg = { input: 1, snapshot: 2, flowers: 3, flowerDelta: 4, comb: 5, combDelta: 6 } as const;
