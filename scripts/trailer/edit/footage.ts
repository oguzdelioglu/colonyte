// Reads the recordings: videos of the canvas (H.264) and picture series of the whole page.
import type { Footage, Tag } from '../recorder.ts';

const FRAME_MICROSECONDS = 1e6 / 60;
/** Encoded frames that wait in the decoder at the same time. */
const MAX_QUEUE = 8;
/** Pictures of a series that are loaded ahead. */
const PICTURES_AHEAD = 4;

export interface Clip {
  readonly width: number;
  readonly height: number;
  readonly length: number;
  /** The picture is valid until the next call. */
  frame(index: number): Promise<VideoFrame | ImageBitmap>;
  tags(index: number): Tag[];
  close(): void;
}

class Video implements Clip {
  readonly width: number;
  readonly height: number;
  readonly length: number;
  private readonly bytes: Uint8Array;
  private readonly footage: Footage;
  private readonly starts: number[] = [];
  private readonly frames = new Map<number, VideoFrame>();
  private decoder: VideoDecoder;
  /** Next frame for the decoder. */
  private next = 0;
  private wake = () => {};
  private failure: Error | null = null;

  constructor(bytes: Uint8Array, footage: Footage) {
    this.bytes = bytes;
    this.footage = footage;
    this.width = footage.width;
    this.height = footage.height;
    this.length = footage.sizes.length;
    let start = 0;
    for (const size of footage.sizes) {
      this.starts.push(start);
      start += size;
    }
    this.decoder = this.newDecoder();
  }

  async frame(index: number): Promise<VideoFrame> {
    const wanted = Math.min(this.length - 1, Math.max(0, index));
    for (const [number, frame] of this.frames) {
      if (number >= wanted) continue;
      frame.close();
      this.frames.delete(number);
    }
    const isAhead = wanted >= this.next || this.frames.has(wanted);
    const key = this.footage.keys.findLast((number) => number <= wanted) ?? 0;
    if (!isAhead || (wanted > this.next && key > this.next)) this.seek(key);
    for (;;) {
      if (this.failure) throw this.failure;
      const frame = this.frames.get(wanted);
      if (frame) return frame;
      while (this.decoder.decodeQueueSize < MAX_QUEUE && this.next < this.length) this.decodeNext();
      if (this.next >= this.length && this.decoder.decodeQueueSize === 0) await this.decoder.flush();
      else
        await new Promise<void>((resolve) => {
          this.wake = resolve;
        });
    }
  }

  tags(index: number) {
    return this.footage.tags[Math.min(this.length - 1, Math.max(0, index))] ?? [];
  }

  close() {
    for (const frame of this.frames.values()) frame.close();
    this.frames.clear();
    if (this.decoder.state !== 'closed') this.decoder.close();
  }

  private seek(key: number) {
    this.close();
    this.decoder = this.newDecoder();
    this.next = key;
  }

  private decodeNext() {
    const index = this.next++;
    const start = this.starts[index]!;
    this.decoder.decode(
      new EncodedVideoChunk({
        type: this.footage.keys.includes(index) ? 'key' : 'delta',
        timestamp: Math.round(index * FRAME_MICROSECONDS),
        data: this.bytes.subarray(start, start + this.footage.sizes[index]!),
      }),
    );
  }

  private newDecoder() {
    const { codec, width, height, colorSpace } = this.footage;
    const decoder = new VideoDecoder({
      output: (frame) => {
        this.frames.set(Math.round(frame.timestamp / FRAME_MICROSECONDS), frame);
        this.wake();
      },
      error: (error) => {
        this.failure = error;
        this.wake();
      },
    });
    decoder.ondequeue = () => this.wake();
    decoder.configure({ codec, codedWidth: width, codedHeight: height, ...(colorSpace ? { colorSpace } : {}) });
    return decoder;
  }
}

class Pictures implements Clip {
  readonly width: number;
  readonly height: number;
  readonly length: number;
  private readonly address: string;
  private readonly loaded = new Map<number, Promise<ImageBitmap>>();

  private constructor(address: string, length: number, first: ImageBitmap) {
    this.address = address;
    this.length = length;
    this.width = first.width;
    this.height = first.height;
  }

  static async open(address: string, length: number) {
    const first = await loadPicture(`${address}/0000.jpg`);
    const pictures = new Pictures(address, length, first);
    first.close();
    return pictures;
  }

  async frame(index: number): Promise<ImageBitmap> {
    const wanted = Math.min(this.length - 1, Math.max(0, index));
    for (const [number, picture] of this.loaded) {
      if (number >= wanted && number <= wanted + PICTURES_AHEAD) continue;
      void picture.then((bitmap) => bitmap.close());
      this.loaded.delete(number);
    }
    for (let number = wanted; number <= Math.min(this.length - 1, wanted + PICTURES_AHEAD); number++) {
      if (this.loaded.has(number)) continue;
      this.loaded.set(number, loadPicture(`${this.address}/${String(number).padStart(4, '0')}.jpg`));
    }
    return this.loaded.get(wanted)!;
  }

  tags() {
    return [];
  }

  close() {
    for (const picture of this.loaded.values()) void picture.then((bitmap) => bitmap.close());
    this.loaded.clear();
  }
}

async function loadPicture(address: string): Promise<ImageBitmap> {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`${address} is missing`);
  return createImageBitmap(await response.blob());
}

/** Opens a recording, for example `wide/face`. */
export async function openClip(name: string): Promise<Clip> {
  const address = `/takes/${name}`;
  const response = await fetch(`${address}.json`);
  if (!response.ok) throw new Error(`The recording ${name} is missing`);
  const description = await response.json();
  // a series of pictures has only a length
  if ('length' in description) return Pictures.open(address, description.length);
  const video = await fetch(`${address}.h264`);
  return new Video(new Uint8Array(await video.arrayBuffer()), description);
}
