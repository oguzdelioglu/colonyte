// QR codes for the invitation link: byte mode, error correction level M, versions 1 to 10. That is enough for 213 bytes.
import { QrMatrix } from './qr/matrix.ts';
import { createDivisor, errorCorrection } from './qr/reed-solomon.ts';

const MAX_VERSION = 10;
/** Error correction bytes per block and number of blocks, by version, starting with version 1. */
const CORRECTION_BYTES = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCK_COUNTS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

const BYTE_MODE = 0b0100;
/** Unused space is filled with these bytes in turn. */
const PADDING = [0xec, 0x11];
/** Fills the gap at the end of the data in shorter blocks. */
const NO_BYTE = -1;

/** All bytes of a version, for data and error correction. */
function totalBytes(version: number): number {
  let bits = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const alignmentPatterns = Math.floor(version / 7) + 2;
    bits -= (25 * alignmentPatterns - 10) * alignmentPatterns - 55;
    if (version >= 7) bits -= 36;
  }
  return bits >> 3;
}

const dataBytes = (version: number) =>
  totalBytes(version) - CORRECTION_BYTES[version - 1]! * BLOCK_COUNTS[version - 1]!;

/** From version 10 on the length is written with 16 bits instead of 8. */
const lengthBits = (version: number) => (version > 9 ? 16 : 8);

/** The smallest version that holds the text, or null. */
function chooseVersion(length: number): number | null {
  for (let version = 1; version <= MAX_VERSION; version++) {
    // Mode and end mark together take one byte.
    const header = 1 + lengthBits(version) / 8;
    if (length + header <= dataBytes(version)) return version;
  }
  return null;
}

/** Mode, length, text, end mark and padding. */
function encodeData(text: Uint8Array, version: number): number[] {
  const capacity = dataBytes(version);
  const bits: number[] = [];
  const append = (value: number, count: number) => {
    for (let i = count - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  append(BYTE_MODE, 4);
  append(text.length, lengthBits(version));
  for (const byte of text) append(byte, 8);
  append(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(Number.parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < capacity; i++) data.push(PADDING[i % PADDING.length]!);
  return data;
}

/** Divides the data into blocks and adds the error correction to each one. The first blocks can be a byte shorter. */
function createBlocks(data: number[], version: number): number[][] {
  const count = BLOCK_COUNTS[version - 1]!;
  const correctionBytes = CORRECTION_BYTES[version - 1]!;
  const total = totalBytes(version);
  const shortBlocks = count - (total % count);
  const shortLength = Math.floor(total / count) - correctionBytes;
  const divisor = createDivisor(correctionBytes);
  const blocks: number[][] = [];
  let start = 0;
  for (let i = 0; i < count; i++) {
    const isShort = i < shortBlocks;
    const part = data.slice(start, start + shortLength + (isShort ? 0 : 1));
    start += part.length;
    blocks.push([...part, ...(isShort ? [NO_BYTE] : []), ...errorCorrection(part, divisor)]);
  }
  return blocks;
}

/** Takes one byte of each block in turn, so that damage in one place is spread over all blocks. */
function interleave(blocks: number[][]): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < blocks[0]!.length; i++) {
    for (const block of blocks) if (block[i] !== NO_BYTE) bytes.push(block[i]!);
  }
  return bytes;
}

/** The rows of a code, dark modules are true. Null when the text is too long. */
export function qr(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const version = chooseVersion(bytes.length);
  if (version === null) return null;
  const matrix = new QrMatrix(version);
  matrix.placeData(interleave(createBlocks(encodeData(bytes, version), version)));
  matrix.applyBestMask();
  return matrix.modules;
}

/** Light border around the code. */
const BORDER = 3;

/** The code with its border as an SVG with a single path. Empty when the text is too long. */
export function qrSvg(text: string): string {
  const modules = qr(text);
  if (!modules) return '';
  const size = modules.length + 2 * BORDER;
  let path = '';
  modules.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let width = 1;
      while (row[x + width]) width++;
      path += `M${x + BORDER} ${y + BORDER}h${width}v1h-${width}z`;
      x += width;
    }
  });
  return `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR"><rect width="${size}" height="${size}" fill="#fff4d9"/><path d="${path}" fill="#171007"/></svg>`;
}
