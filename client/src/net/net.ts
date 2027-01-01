// Connection to the server: clock, snapshots and samples of the other entities. ?lag=120 adds an artificial delay in ms.

import { Mode } from '../../../shared/actions.ts';
import { DT, Kind } from '../../../shared/constants.ts';
import {
  decodeRuns,
  Msg,
  type NetEntity,
  type NetInput,
  Reader,
  readEntity,
  readSelf,
  type SelfState,
  surfaceBasis,
  unpackAngle,
  unpackDirection,
  unpackPosition,
  Writer,
  writeInput,
} from '../../../shared/protocol.ts';
import { CELLS } from '../../../shared/world.ts';
import type { NetEvents, ServerFrame } from './messages.ts';
import type { Sample } from './samples.ts';

export { type MovingSample, type Sample, sampleAt } from './samples.ts';

/** Another bee or animal: its last known state and where it was during the last moments. */
export interface Remote {
  net: NetEntity;
  samples: Sample[];
  /** Usual time between two samples in seconds. */
  gap: number;
  /** Server time at which the current action began. */
  actStartedAt: number;
  act: number;
  bornAt: number;
}

const PING_INTERVAL_MS = 1500;
const RATE_INTERVAL_MS = 1000;
/** Time between two snapshots in seconds. */
const SNAPSHOT_SECONDS = 0.067;
/** After a longer silence the entity stood still until just before the new sample. */
const SILENCE_SECONDS = 0.4;
const MAX_SAMPLES = 12;
/** The age of an action comes in steps of 1/15 s. */
const ACTION_AGE_STEPS = 15;
const MAX_CLOCK_LEAD_SECONDS = 1;
/** One changed flower or cell: its number (2 bytes) and its value. */
const CHANGE_BYTES = 3;
/** The server can be newer than this page. Nobody here knows how to draw another kind of being, so it stays unseen. */
const KNOWN_KINDS: ReadonlySet<number> = new Set(Object.values(Kind));

type Handler = (message: never) => void;

export class Net {
  ws!: WebSocket;
  self: SelfState | null = null;
  known = new Map<number, NetEntity>();
  remotes = new Map<number, Remote>();
  tick = 0;
  /** Smoothed round trip time in ms. */
  rtt = 0;
  bytes = 0;
  /** Bytes received per second. */
  rate = 0;
  /** Clock of the server (seconds since 1970) minus the clock of the page. */
  epoch = 0;
  flowers: Uint8Array | null = null;
  comb: Uint8Array = new Uint8Array(CELLS);
  combReady = false;
  open = false;
  lag = 0;
  onSelf: (self: SelfState) => void = () => {};
  /** A flower or a cell has changed; -1: all of them. */
  onFlower: (id: number) => void = () => {};
  onComb: (id: number) => void = () => {};
  /** Tick time of the server minus the clock of the page. */
  private tickOffset = -Infinity;
  private readonly handlers = new Map<string, Handler[]>();
  private readonly inputWriter = new Writer(64);
  private lastPingAt = 0;
  private rateBytes = 0;
  private rateAt = 0;

  constructor(lag = 0) {
    this.lag = lag;
  }

  listen<Name extends keyof NetEvents>(name: Name, handler: (message: NetEvents[Name]) => void): void;
  listen(name: string, handler: Handler): void;
  listen(name: string, handler: Handler) {
    const handlers = this.handlers.get(name) ?? [];
    handlers.push(handler);
    this.handlers.set(name, handlers);
  }

  /**
   * Messages without a listener come from a newer server and are passed over. A listener that stumbles over something new
   * in one that it knows does not keep the others from hearing it.
   */
  private emit(name: string, message: unknown) {
    for (const handler of this.handlers.get(name) ?? []) {
      try {
        handler(message as never);
      } catch (error) {
        reportError(error);
      }
    }
  }

  // ---- connection ----

  connect(url: string) {
    const socket = new WebSocket(url);
    this.ws = socket;
    socket.binaryType = 'arraybuffer';
    const delay = this.lag / 2;
    // Events of a socket that has been replaced since are ignored.
    socket.onopen = () => {
      if (this.ws !== socket) return;
      this.open = true;
      this.emit('open', null);
    };
    socket.onclose = (event) => {
      if (this.ws !== socket) return;
      this.open = false;
      this.rtt = 0;
      this.emit('close', event);
    };
    socket.onmessage = (event) => {
      const receive = () => {
        if (this.ws === socket) this.receive(event.data);
      };
      if (delay) setTimeout(receive, delay);
      else receive();
    };
  }

  close() {
    this.ws?.close();
  }

  /** Gives the connection up on purpose: nobody hears of it. */
  drop() {
    const socket = this.ws;
    if (!socket) return;
    socket.onclose = null;
    socket.onmessage = null;
    socket.onopen = null;
    socket.close();
    this.open = false;
    this.self = null;
    this.known.clear();
    this.remotes.clear();
  }

  send(message: unknown) {
    this.transmit(JSON.stringify(message));
  }

  input(input: NetInput) {
    writeInput(this.inputWriter.reset(), input);
    this.transmit(this.inputWriter.done());
  }

  private transmit(data: string | Uint8Array<ArrayBuffer>) {
    const deliver = () => {
      if (this.ws.readyState === WebSocket.OPEN) this.ws.send(data);
    };
    if (this.lag) setTimeout(deliver, this.lag / 2);
    else deliver();
  }

  /** Runs in every frame: pings from time to time and measures the received data. */
  measure(now: number) {
    if (now - this.lastPingAt > PING_INTERVAL_MS && this.open) {
      this.lastPingAt = now;
      this.send({ t: 'ping', c: performance.now(), rtt: Math.round(this.rtt) });
    }
    if (now - this.rateAt > RATE_INTERVAL_MS) {
      this.rate = (this.bytes - this.rateBytes) / ((now - this.rateAt) / 1000);
      this.rateBytes = this.bytes;
      this.rateAt = now;
    }
  }

  // ---- clocks ----

  /** Estimated clock of the server in seconds since 1970. */
  now() {
    return performance.now() / 1000 + this.epoch;
  }

  /** Estimated tick time of the server in seconds: follows the packets with the least delay and corrects itself slowly. */
  serverTickTime() {
    return performance.now() / 1000 + this.tickOffset;
  }

  private followTickTime(time: number) {
    const offset = time - performance.now() / 1000;
    const isLeastDelay = offset > this.tickOffset || this.tickOffset === -Infinity;
    if (isLeastDelay || offset < this.tickOffset - MAX_CLOCK_LEAD_SECONDS) this.tickOffset = offset;
    else this.tickOffset += (offset - this.tickOffset) * 0.02;
  }

  private followPong(sentAt: number, serverSeconds: number) {
    const now = performance.now();
    const roundTrip = now - sentAt;
    this.rtt = this.rtt ? this.rtt * 0.8 + roundTrip * 0.2 : roundTrip;
    this.epoch = serverSeconds - (now - roundTrip / 2) / 1000;
  }

  // ---- messages ----

  private receive(data: string | ArrayBuffer) {
    if (typeof data === 'string') {
      this.bytes += data.length;
      this.readText(JSON.parse(data));
    } else {
      this.bytes += data.byteLength;
      this.readBinary(new Reader(data));
    }
  }

  private readText(message: ServerFrame) {
    if (message.t === 'pong') {
      this.followPong(message.c, message.s);
      return;
    }
    if (message.t === 'welcome') {
      this.epoch = message.now - performance.now() / 1000;
      this.known.clear();
      this.remotes.clear();
      this.tickOffset = -Infinity;
    }
    if (message.t === 'ev') for (const event of message.l) this.emit(event.t, event);
    else this.emit(message.t, message);
  }

  private readBinary(reader: Reader) {
    switch (reader.u8()) {
      case Msg.snapshot:
        this.readSnapshot(reader);
        break;
      case Msg.flowers: {
        const count = reader.u16();
        this.flowers = decodeRuns(reader.bytes(reader.left), count);
        this.onFlower(-1);
        break;
      }
      case Msg.flowerDelta:
        while (reader.left >= CHANGE_BYTES) {
          const id = reader.u16();
          const value = reader.u8();
          if (this.flowers) this.flowers[id] = value;
          this.onFlower(id);
        }
        break;
      case Msg.comb:
        this.comb = decodeRuns(reader.bytes(reader.left), CELLS);
        this.combReady = true;
        this.onComb(-1);
        break;
      case Msg.combDelta:
        while (reader.left >= CHANGE_BYTES) {
          const id = reader.u16();
          const value = reader.u8();
          this.comb[id] = value;
          this.onComb(id);
        }
        break;
    }
  }

  private readSnapshot(reader: Reader) {
    this.tick = reader.u32();
    const time = this.tick * DT;
    this.followTickTime(time);
    const self = readSelf(reader);
    this.self = self;
    const changedCount = reader.u8();
    const goneCount = reader.u8();
    for (let i = 0; i < changedCount; i++) {
      const entity = readEntity(reader, this.known);
      if (entity && KNOWN_KINDS.has(entity.kind)) this.addSample(entity, time);
    }
    for (let i = 0; i < goneCount; i++) {
      const id = reader.u16();
      this.known.delete(id);
      this.remotes.delete(id);
    }
    this.onSelf(self);
  }

  private addSample(entity: NetEntity, time: number) {
    const remote = this.remoteOf(entity, time);
    const actionAge = entity.actAge / ACTION_AGE_STEPS;
    if (remote.act !== entity.act || actionAge < 0.2) {
      remote.act = entity.act;
      remote.actStartedAt = time - actionAge;
    }
    const buffer = remote.samples;
    const last = buffer[buffer.length - 1];
    if (last) {
      const gap = time - last.t;
      if (gap > SILENCE_SECONDS) buffer.push({ ...last, t: time - SNAPSHOT_SECONDS });
      else if (gap > 0) remote.gap = remote.gap * 0.8 + gap * 0.2;
    }
    buffer.push(sampleOf(entity, time));
    if (buffer.length > MAX_SAMPLES) buffer.shift();
  }

  private remoteOf(entity: NetEntity, time: number): Remote {
    const existing = this.remotes.get(entity.id);
    if (existing && existing.net === entity) return existing;
    const remote: Remote = {
      net: entity,
      samples: [],
      gap: SNAPSHOT_SECONDS,
      actStartedAt: time,
      act: entity.act,
      bornAt: time,
    };
    this.remotes.set(entity.id, remote);
    return remote;
  }
}

const signedByte = (value: number) => (value > 127 ? value - 256 : value);

/** Unpacks position and direction. In flight there is only a heading, on a surface also its normal. */
function sampleOf(entity: NetEntity, time: number): Sample {
  const sample: Sample = {
    t: time,
    x: unpackPosition(entity.px),
    y: unpackPosition(entity.py),
    z: unpackPosition(entity.pz),
    nx: 0,
    ny: 1,
    nz: 0,
    hx: 0,
    hy: 0,
    hz: 0,
    mode: entity.mode,
  };
  const angle = unpackAngle(entity.o0);
  if (entity.mode === Mode.fly) {
    sample.hx = -Math.sin(angle);
    sample.hz = -Math.cos(angle);
    return sample;
  }
  const [nx, ny, nz] = unpackDirection(signedByte(entity.o1), signedByte(entity.o2));
  const [ux, uy, uz, vx, vy, vz] = surfaceBasis(nx, ny, nz);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  sample.nx = nx;
  sample.ny = ny;
  sample.nz = nz;
  sample.hx = ux * c + vx * s;
  sample.hy = uy * c + vy * s;
  sample.hz = uz * c + vz * s;
  return sample;
}
