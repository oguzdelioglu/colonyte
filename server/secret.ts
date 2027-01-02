// Comparing something secret with what somebody has sent.
import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (text: string) => createHash('sha256').update(text).digest();

/** Takes the same time wherever the two differ. */
export const isSame = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));
