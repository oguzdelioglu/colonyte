// The network protocol. Everything that is sent often (input and snapshots) is binary, rare events are JSON in text
// frames. A change to the binary format needs a new PROTOCOL number. The parts are in ./protocol.
export { Reader, Writer } from './protocol/bytes.ts';
export { EntFlag, type NetEnt, readEnt, writeEnt } from './protocol/entities.ts';
export { INPUT_BYTES, type NetInput, quantInput, readInput, writeInput } from './protocol/input.ts';
export { Msg, PROTOCOL } from './protocol/messages.ts';
export { angD, angQ, octDec, octEnc, packLook, posD, posQ, surfBasis, unpackLook } from './protocol/packing.ts';
export { rle, unrle } from './protocol/run-length.ts';
export { Flag, readSelf, type SelfState, writeSelf } from './protocol/self.ts';
