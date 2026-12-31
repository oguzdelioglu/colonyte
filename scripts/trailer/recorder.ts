// Records the canvas of the game frame by frame as H.264. The functions here run in the page.
import type { SlowClock } from './slow-clock.ts';

export const FRAMES_PER_SECOND = 60;

export interface Take {
  /** Address that receives the video and the list of its frames. */
  upload: string;
  frames: number;
  /** Seconds of the game per second of the video; more than one value: evenly spread points of a curve. */
  speeds: number[];
  bitrate: number;
}

export interface TakeReport {
  /** Frames that were drawn more than a frame too late. */
  late: number;
  milliseconds: number;
  megabytes: number;
}

/** Name tag of a player: name, place on the screen (0..1) and distance from the camera (cm). */
export type Tag = [name: string, x: number, y: number, distance: number];

/** What the editor needs to know about a recording. */
export interface Footage {
  width: number;
  height: number;
  codec: string;
  colorSpace: VideoColorSpaceInit | null;
  /** Bytes of every frame in the video file, and which frames can be decoded without the ones before. */
  sizes: number[];
  keys: number[];
  tags: Tag[][];
}

/** Runs in the page: draws and records one shot. */
export async function recordTake({ upload, frames, speeds, bitrate }: Take): Promise<TakeReport> {
  const page = window as any;
  const clock: SlowClock = page.slowClock;
  const canvas = document.querySelector('#c') as HTMLCanvasElement;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const footage: Footage = {
    width: canvas.width,
    height: canvas.height,
    codec: 'avc1.640034',
    colorSpace: null,
    sizes: [],
    keys: [],
    tags: [],
  };
  let failure: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      if (chunk.type === 'key') footage.keys.push(footage.sizes.length);
      footage.sizes.push(bytes.length);
      footage.colorSpace ??= metadata?.decoderConfig?.colorSpace ?? null;
      chunks.push(bytes);
    },
    error: (error) => {
      failure = error;
    },
  });
  encoder.configure({
    codec: footage.codec,
    width: canvas.width,
    height: canvas.height,
    bitrate,
    framerate: 60,
    latencyMode: 'quality',
    hardwareAcceleration: 'prefer-hardware',
    avc: { format: 'annexb' },
  });

  const speedAt = (share: number) => {
    const position = share * (speeds.length - 1);
    const index = Math.min(speeds.length - 1, Math.floor(position));
    const next = speeds[Math.min(speeds.length - 1, index + 1)]!;
    return speeds[index]! + (next - speeds[index]!) * (position - index);
  };

  const startedAt = Date.now();
  let time = performance.now();
  // the change from the running clock to the held one is a jolt, which is over before the first recorded frame
  const warmUpFrames = 10;
  for (let i = 0; i < warmUpFrames; i++) {
    while (performance.now() < time) await clock.rest(1);
    clock.hold(time);
    page.step(1 / 60);
    clock.release();
    time += 1000 / 60;
  }
  page.film.startedAt = time;
  page.film.rewind?.();
  let late = 0;
  for (let i = 0; i < frames && !failure; i++) {
    const seconds = speedAt(i / Math.max(1, frames - 1)) / 60;
    while (performance.now() < time || encoder.encodeQueueSize > 3) await clock.rest(1);
    if (performance.now() > time + seconds * 1000) late++;
    clock.hold(time);
    page.step(seconds);
    footage.tags.push(page.film.tags?.() ?? []);
    clock.release();
    const picture = new VideoFrame(canvas, { timestamp: (i * 1e6) / 60, duration: 1e6 / 60 });
    encoder.encode(picture, { keyFrame: i % 30 === 0 });
    picture.close();
    time += seconds * 1000;
  }
  await encoder.flush();
  if (failure) throw failure;
  const video = new Blob(chunks);
  await fetch(`${upload}.h264`, { method: 'POST', body: video, mode: 'no-cors' });
  await fetch(`${upload}.json`, { method: 'POST', body: JSON.stringify(footage), mode: 'no-cors' });
  return { late, milliseconds: (Date.now() - startedAt) / clock.rate, megabytes: video.size / 1e6 };
}
