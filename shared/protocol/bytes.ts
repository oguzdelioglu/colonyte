// Reading and writing of binary messages. All numbers are little-endian.

/** Longest text in a message, in bytes of UTF-8. */
const MAX_TEXT_BYTES = 60;

export class Writer {
  buf: Uint8Array;
  view: DataView;
  /** Bytes written so far. */
  n = 0;
  constructor(size = 4096) {
    this.buf = new Uint8Array(size);
    this.view = new DataView(this.buf.buffer);
  }
  /** Makes room for the next bytes. */
  private reserve(count: number) {
    if (this.n + count <= this.buf.length) return;
    const larger = new Uint8Array(Math.max(this.buf.length * 2, this.n + count));
    larger.set(this.buf.subarray(0, this.n));
    this.buf = larger;
    this.view = new DataView(larger.buffer);
  }
  u8(value: number) {
    this.reserve(1);
    this.view.setUint8(this.n, value);
    this.n += 1;
    return this;
  }
  i8(value: number) {
    this.reserve(1);
    this.view.setInt8(this.n, value);
    this.n += 1;
    return this;
  }
  u16(value: number) {
    this.reserve(2);
    this.view.setUint16(this.n, value, true);
    this.n += 2;
    return this;
  }
  i16(value: number) {
    this.reserve(2);
    this.view.setInt16(this.n, value, true);
    this.n += 2;
    return this;
  }
  u24(value: number) {
    this.reserve(3);
    this.view.setUint16(this.n, value & 65535, true);
    this.view.setUint8(this.n + 2, value >>> 16);
    this.n += 3;
    return this;
  }
  u32(value: number) {
    this.reserve(4);
    this.view.setUint32(this.n, value, true);
    this.n += 4;
    return this;
  }
  f32(value: number) {
    this.reserve(4);
    this.view.setFloat32(this.n, value, true);
    this.n += 4;
    return this;
  }
  /** Text as UTF-8 after one byte for its length. Longer texts are cut off after a whole character. */
  str(text: string) {
    const encoded = new Uint8Array(MAX_TEXT_BYTES);
    const { written } = new TextEncoder().encodeInto(text, encoded);
    this.u8(written);
    return this.bytes(encoded.subarray(0, written));
  }
  bytes(data: Uint8Array) {
    this.reserve(data.length);
    this.buf.set(data, this.n);
    this.n += data.length;
    return this;
  }
  /** Starts a new message in the same buffer. */
  reset() {
    this.n = 0;
    return this;
  }
  /** A copy of the message. */
  done() {
    return this.buf.slice(0, this.n);
  }
}

/** Reads a message. Reading past its end throws a RangeError. */
export class Reader {
  view: DataView;
  /** Bytes read so far. */
  n = 0;
  private data: Uint8Array;
  constructor(message: ArrayBuffer | Uint8Array) {
    this.data = message instanceof Uint8Array ? message : new Uint8Array(message);
    this.view = new DataView(this.data.buffer, this.data.byteOffset, this.data.byteLength);
  }
  /** Bytes that are not read yet. */
  get left() {
    return this.view.byteLength - this.n;
  }
  u8() {
    return this.view.getUint8(this.n++);
  }
  i8() {
    return this.view.getInt8(this.n++);
  }
  u16() {
    const value = this.view.getUint16(this.n, true);
    this.n += 2;
    return value;
  }
  i16() {
    const value = this.view.getInt16(this.n, true);
    this.n += 2;
    return value;
  }
  u24() {
    const value = this.view.getUint16(this.n, true) | (this.view.getUint8(this.n + 2) << 16);
    this.n += 3;
    return value;
  }
  u32() {
    const value = this.view.getUint32(this.n, true);
    this.n += 4;
    return value;
  }
  f32() {
    const value = this.view.getFloat32(this.n, true);
    this.n += 4;
    return value;
  }
  str() {
    const length = this.u8();
    const text = new TextDecoder().decode(this.data.subarray(this.n, this.n + length));
    this.n += length;
    return text;
  }
  bytes(length: number) {
    const copy = this.data.slice(this.n, this.n + length);
    this.n += length;
    return copy;
  }
}
