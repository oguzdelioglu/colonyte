// The rules of the chat, in the order in which they are shown: before the first message, in the guide and in the terms.
import type { MessageKey } from './index.ts';

export const CHAT_RULES: readonly MessageKey[] = [
  'chat.ruleKind',
  'chat.ruleClean',
  'chat.rulePrivate',
  'chat.ruleSpam',
  'chat.ruleReport',
];
