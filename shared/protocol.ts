// The network protocol. Everything that is sent often (input and snapshots) is binary, rare events are JSON in text
// frames. Older versions of the game must go on understanding both, see ./protocol/messages.ts. The parts are in ./protocol.
export { Reader, Writer } from './protocol/bytes.ts';
export { EntFlag, type NetEntity, readEntity, writeEntity } from './protocol/entities.ts';
export { INPUT_BYTES, type NetInput, quantInput, readInput, writeInput } from './protocol/input.ts';
export { MIN_PROTOCOL, Msg, PROTOCOL } from './protocol/messages.ts';
export {
  packAngle,
  packDirection,
  packLook,
  packPosition,
  surfaceBasis,
  unpackAngle,
  unpackDirection,
  unpackLook,
  unpackPosition,
} from './protocol/packing.ts';
export { decodeRuns, encodeRuns } from './protocol/run-length.ts';
export { Flag, readSelf, type SelfState, writeSelf } from './protocol/self.ts';
