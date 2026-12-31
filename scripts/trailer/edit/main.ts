// The editor: puts the recordings, the texts and the transitions together. cut.ts opens this page and asks for frames.
import { FORMATS, type FormatName } from '../formats.ts';
import type { Tag } from '../recorder.ts';
import { type Language, type Scene, type SceneLook, scenes } from '../script.ts';
import { DURATION, SCENES } from '../timeline.ts';
import { drawActs } from './acts.ts';
import { Board } from './board.ts';
import { type Composition, Compositor, type Layer, type Look } from './compositor.ts';
import { clamp, easeIn, easeInOut, easeOut, mix } from './easing.ts';
import { type Clip, openClip } from './footage.ts';

const FRAMES_PER_SECOND = 60;
const KEY_EVERY = 60;

function lookOf(look: SceneLook, zoom: number): Look {
  const { exposure = 1, contrast = 0, saturation = 1, warmth = 0 } = look;
  const { shade = [0, 0, 0, 0], vignette = 0, glow = 0, blur = 0, lift = 0 } = look;
  return {
    view: [zoom, 0, 0, 0],
    grade: [exposure, contrast, saturation, warmth],
    shade,
    light: [vignette, glow, blur, lift],
  };
}

/** Flashes of light at the cuts: red, green, blue, strength, and how fast they fade. */
function flashAt(time: number): Composition['flash'] {
  // the bee flies out into the light
  if (time >= SCENES.reveal - 0.45 && time < SCENES.reveal)
    return [1, 0.97, 0.86, easeIn((time - SCENES.reveal + 0.45) / 0.45)];
  if (time >= SCENES.reveal && time < SCENES.reveal + 0.9)
    return [1, 0.97, 0.86, (1 - (time - SCENES.reveal) / 0.9) ** 2.2];
  for (const [from, strength] of [
    [SCENES.mantis, 0.5],
    [SCENES.siege, 0.35],
    [SCENES.hornet, 0.6],
    [SCENES.end, 0.75],
  ] as const) {
    const since = time - from;
    if (since >= 0 && since < 0.3) return [1, 0.93, 0.74, strength * (1 - since / 0.3) ** 2];
  }
  return [0, 0, 0, 0];
}

/** The story ends in the dark. */
const FADE_OUT = 0.7;

class Editor {
  readonly canvas: OffscreenCanvas;
  private readonly board: Board;
  private readonly compositor: Compositor;
  private readonly scenes: Scene[];
  private readonly format: FormatName;
  private readonly language: Language;
  private readonly clips = new Map<string, Promise<Clip>>();
  private readonly scale: number;

  constructor(format: FormatName, language: Language, scale: number) {
    const { width, height } = FORMATS[format];
    this.format = format;
    this.language = language;
    this.scale = scale;
    this.scenes = scenes(format);
    this.canvas = new OffscreenCanvas(width * scale, height * scale);
    this.board = new Board(this.canvas.getContext('2d', { alpha: false })!, format, language, scale);
    this.compositor = new Compositor(width * scale, height * scale);
  }

  private clip(name: string) {
    let clip = this.clips.get(name);
    if (!clip) {
      clip = openClip(name);
      this.clips.set(name, clip);
    }
    return clip;
  }

  /** Closes the recordings that are not needed any more. */
  private tidy(used: Set<string>) {
    for (const [name, clip] of this.clips) {
      if (used.has(name)) continue;
      this.clips.delete(name);
      void clip.then((opened) => opened.close());
    }
  }

  async draw(time: number) {
    const { board, compositor, scenes: all, format, language } = this;
    const { context } = board;
    const used = new Set<string>();
    const index = all.findLastIndex(({ from }) => time >= from);
    const current = all[index]!;
    const next = all[index + 1];
    const frameOf = async (scene: Scene): Promise<[Layer, Tag[]]> => {
      const name = `${format}/${scene.shot}`;
      used.add(name);
      const clip = await this.clip(name);
      const seconds = time - scene.from + scene.start;
      const number = Math.round(seconds * FRAMES_PER_SECOND);
      const [from, to] = scene.zoom ?? [1, 1];
      const share = clamp((time - scene.from) / (Math.min(scene.until, DURATION) - scene.from));
      // a zoom that begins on the beat is fast at first
      const zoom = mix(from, to, from > to ? easeOut(share) : easeIn(share) * 0.4 + share * 0.6);
      return [{ picture: await clip.frame(number), look: lookOf(scene.look, zoom) }, clip.tags(number)];
    };

    // a scene enters a little before its beginning, or the last one is still there
    let transition: Composition['transition'] = 'none';
    let progress = 0;
    let origin: [number, number] = [0.5, 0.5];
    let pair: [Scene, Scene?] = [current];
    for (const [before, entering] of [
      [current, next],
      [all[index - 1], current],
    ] as const) {
      const entrance = entering?.entrance;
      if (!before || !entering || !entrance) continue;
      const share = (time - entering.from + entrance.before) / (entrance.before + entrance.after);
      if (share <= 0 || share >= 1) continue;
      pair = [before, entering];
      transition = entrance.kind;
      progress = share;
      origin = entrance.origin ?? origin;
    }
    const [layer, tags] = await frameOf(pair[0]);
    const layers: Composition['layers'] = [layer];
    let names = tags;
    if (pair[1]) {
      const [entering, enteringTags] = await frameOf(pair[1]);
      // two scenes can use the same recording
      layers.push(entering);
      if (pair[1] === current) names = enteringTags;
    }
    compositor.draw({ layers, transition, progress, origin, flash: flashAt(time) });

    const page = await this.pageAt(time, language, used);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(compositor.canvas, 0, 0);
    context.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    board.time = time;
    drawActs(board, { page, tags: names });
    const dark = easeInOut(clamp((time - DURATION + FADE_OUT) / FADE_OUT));
    if (dark > 0) board.layer(dark, () => context.fillRect(0, 0, board.width, board.height));
    this.tidy(used);
  }

  /** The filmed page for the scenes with a device. Tall devices show the game on a phone. */
  private async pageAt(time: number, language: Language, used: Set<string>) {
    const suffix = language === 'en' ? 'En' : 'Tr';
    const directory = this.format === 'wide' ? 'wide' : 'tall';
    for (const [shot, from, until] of [
      ['play', SCENES.play, SCENES.seasons],
      ['start', SCENES.start, SCENES.end + 0.2],
    ] as const) {
      if (time < from || time >= until) continue;
      const name = `${directory}/${shot}${suffix}`;
      used.add(name);
      return (await this.clip(name)).frame(Math.round((time - from) * FRAMES_PER_SECOND));
    }
    return null;
  }

  /** Draws and encodes a part of the video, and sends it to `upload`. */
  async render(first: number, count: number, bitrate: number, upload: string) {
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let failure: Error | null = null;
    const encoder = new VideoEncoder({
      output: (chunk) => {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        chunks.push(bytes);
      },
      error: (error) => {
        failure = error;
      },
    });
    const { width, height } = this.canvas;
    encoder.configure({
      codec: 'avc1.640034',
      width,
      height,
      bitrate,
      framerate: FRAMES_PER_SECOND,
      latencyMode: 'quality',
      hardwareAcceleration: 'prefer-hardware',
      avc: { format: 'annexb' },
    });
    for (let i = 0; i < count && !failure; i++) {
      await this.draw((first + i) / FRAMES_PER_SECOND);
      while (encoder.encodeQueueSize > 4) await new Promise((resolve) => setTimeout(resolve, 1));
      const frame = new VideoFrame(this.canvas, { timestamp: (i * 1e6) / FRAMES_PER_SECOND });
      encoder.encode(frame, { keyFrame: i % KEY_EVERY === 0 });
      frame.close();
    }
    if (failure) throw failure;
    await encoder.flush();
    await fetch(upload, { method: 'POST', body: new Blob(chunks) });
  }

  /** One picture of the video as a PNG file (base64). */
  async still(time: number) {
    await this.draw(time);
    const blob = await this.canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(text);
  }
}

const parameters = new URLSearchParams(location.search);
const format = (parameters.get('format') ?? 'wide') as FormatName;
const language = (parameters.get('language') ?? 'en') as Language;
await Promise.all([600, 700, 800, 900].map((weight) => document.fonts.load(`${weight} 40px Rubik`, 'Aağış')));
Object.assign(window, { editor: new Editor(format, language, Number(parameters.get('scale') ?? 1)) });
