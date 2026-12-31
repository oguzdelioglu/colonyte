// Records a page as its player sees and hears it: the game, the display above it and the sound, at normal speed.
// The browser captures its own tab, so no window is needed, and the speakers stay silent.
import { createWriteStream } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright-core';

/** Command line arguments with which Chrome may record a tab without asking. */
export const RECORDING_ARGS = ['--auto-accept-this-tab-capture', '--autoplay-policy=no-user-gesture-required'];

const VIDEO_BITRATE = 60e6;
const AUDIO_BITRATE = 256_000;
const MIME_TYPE = 'video/mp4;codecs=avc1.640034,mp4a.40.2';
/** The first pictures of a capture come late, so the recording begins after this pause. */
const WARM_UP_MS = 2500;

/** Runs before the scripts of the page: turns the sound of the game on and leads it to the recording as well. */
export function tapSound() {
  localStorage.setItem('colonyte.vol.dev', '0.7');
  const taps = new Map<BaseAudioContext, MediaStreamAudioDestinationNode>();
  const page = window as any;
  page.soundOfGame = () => [...taps.values()].flatMap((tap) => tap.stream.getAudioTracks());
  const connect = AudioNode.prototype.connect as (...args: unknown[]) => AudioNode;
  AudioNode.prototype.connect = function (this: AudioNode, target: unknown, ...rest: unknown[]) {
    const { context } = this;
    if (target === context.destination && context instanceof AudioContext) {
      const tap = taps.get(context) ?? context.createMediaStreamDestination();
      taps.set(context, tap);
      connect.call(this, tap);
    }
    return connect.call(this, target, ...rest);
  } as typeof AudioNode.prototype.connect;
}

/** Receives the finished recordings. */
export async function openReceiver() {
  const paths = new Map<string, string>();
  const server = createServer((request, response) => {
    const file = createWriteStream(paths.get(request.url!)!);
    request.pipe(file).on('finish', () => response.end());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    /** The address that writes what it receives to this file. */
    addressFor(path: string) {
      const key = `/${paths.size}`;
      paths.set(key, path);
      return `http://127.0.0.1:${port}${key}`;
    },
    close: () => server.close(),
  };
}

/** Gets everything ready. Afterwards `startRecording` begins at once. */
export async function prepareRecording(page: Page) {
  await page.evaluate(
    async ([mimeType, videoBitsPerSecond, audioBitsPerSecond, warmUp]) => {
      const { innerWidth, innerHeight, devicePixelRatio } = window;
      const capture = await navigator.mediaDevices.getDisplayMedia({
        preferCurrentTab: true,
        video: {
          frameRate: { ideal: 60, max: 60 },
          width: { ideal: Math.round(innerWidth * devicePixelRatio) },
          height: { ideal: Math.round(innerHeight * devicePixelRatio) },
        },
        audio: false,
      } as DisplayMediaStreamOptions);
      const tracks = [...capture.getVideoTracks(), ...(window as any).soundOfGame()];
      const options = { mimeType, videoBitsPerSecond, audioBitsPerSecond, videoKeyFrameIntervalDuration: 1000 };
      const recorder = new MediaRecorder(new MediaStream(tracks), options as MediaRecorderOptions);
      const parts: Blob[] = [];
      recorder.ondataavailable = ({ data }) => parts.push(data);
      Object.assign(window, { recording: { recorder, parts } });
      await new Promise((resolve) => setTimeout(resolve, warmUp));
    },
    [MIME_TYPE, VIDEO_BITRATE, AUDIO_BITRATE, WARM_UP_MS] as const,
  );
}

/** Returns the time of the first picture (ms since 1970), with which recordings of several pages are laid side by side. */
export const startRecording = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const { recorder } = (window as any).recording;
        recorder.onstart = () => resolve(performance.timeOrigin + performance.now());
        recorder.start(1000);
      }),
  );

export const stopRecording = (page: Page, address: string): Promise<void> =>
  page.evaluate(async (url) => {
    const { recorder, parts } = (window as any).recording;
    await new Promise((resolve) => {
      recorder.onstop = resolve;
      recorder.stop();
    });
    await fetch(url, { method: 'POST', body: new Blob(parts), mode: 'no-cors' });
  }, address);
