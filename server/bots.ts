// Bots use the same input interface as players: they think, and only produce a direction and buttons.
// The brain is in ./bots/brain.ts, every role has a file of its own next to it.
export { Brain, type Role } from './bots/brain.ts';
