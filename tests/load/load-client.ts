// A fake player for the load test: a real socket that sends wandering input and measures what comes back.
import { WebSocket } from 'ws';
import { Button } from '../../shared/constants.ts';
import {
  Msg,
  type NetInput,
  PROTOCOL,
  Reader,
  readSelf,
  type SelfState,
  type Writer,
  writeInput,
} from '../../shared/protocol.ts';
import { World } from '../../shared/world.ts';

/** Where a client moves around. The number of the client decides it. */
export const PLACES = ['comb', 'entrance', 'meadow'] as const;
export type Place = (typeof PLACES)[number];

const MAX_SEQUENCE = 65535;
/** First cell and number of cells of the middle comb, where the crowd works. */
const FIRST_CELL = 14400;
const CELL_COUNT = 4800;
/** Every ninth client asks to be a hornet. */
const HORNET_EVERY = 9;

const entrance = new World().gate(24);

export class LoadClient {
  receivedBytes = 0;
  snapshots = 0;
  /** Time between two snapshots, in ms. */
  gaps: number[] = [];
  readonly place: Place;
  private readonly socket: WebSocket;
  private readonly index: number;
  private hasJoined = false;
  private self: SelfState | null = null;
  private lastSnapshotAt = 0;
  private sequence = 0;
  /** Seconds since the start, different for every client, so that they do not all turn at once. */
  private time = Math.random() * 9;

  constructor(index: number, address: string) {
    this.index = index;
    this.place = PLACES[index % PLACES.length]!;
    this.socket = new WebSocket(address);
    this.socket.binaryType = 'nodebuffer';
    this.socket.on('open', () => this.join());
    // a lost connection is found at the end, by counting the clients that are still connected
    this.socket.on('error', () => {});
    this.socket.on('message', (data: Buffer, isBinary: boolean) => this.receive(data, isBinary));
  }

  get isPlaying() {
    return this.hasJoined && this.socket.readyState === WebSocket.OPEN;
  }

  resetMeasurements() {
    this.receivedBytes = 0;
    this.snapshots = 0;
    this.gaps = [];
  }

  /** Sends the input of one tick: turns in curves, sprints and uses things now and then. */
  sendInput(seconds: number, writer: Writer) {
    if (!this.isPlaying) return;
    this.time += seconds;
    const direction = Math.sin(this.time * 0.7) * 2 + this.index;
    this.sequence = (this.sequence + 1) & MAX_SEQUENCE;
    const isSprinting = Math.sin(this.time * 1.3) > 0.7;
    const isUsing = Math.sin(this.time * 0.9) > 0.4;
    const input: NetInput = {
      seq: this.sequence,
      wx: Math.sin(direction) * 0.8,
      wy: this.place === 'comb' ? 0 : this.chooseClimb(),
      wz: -Math.cos(direction) * 0.8,
      yaw: ((direction + Math.PI) % (2 * Math.PI)) - Math.PI,
      pitch: 0,
      btn: (isSprinting ? Button.sprint : 0) | (isUsing ? Button.use : 0),
    };
    writer.reset();
    writeInput(writer, input);
    this.socket.send(writer.done().slice());
  }

  close() {
    this.socket.terminate();
  }

  /** Stays at a height of about 45. */
  private chooseClimb() {
    if (!this.self) return 0;
    return this.self.y < 45 ? 0.5 : -0.2;
  }

  private join() {
    const kind = this.index % HORNET_EVERY === HORNET_EVERY - 1 ? 1 : 0;
    this.send({ t: 'join', name: `Load${this.index}`, kind, lang: 'en', v: PROTOCOL });
  }

  private send(message: object) {
    this.socket.send(JSON.stringify(message));
  }

  private receive(data: Buffer, isBinary: boolean) {
    this.receivedBytes += data.length;
    if (isBinary) this.receiveSnapshot(new Reader(data));
    else if (!this.hasJoined && String(data).includes('"welcome"')) {
      this.hasJoined = true;
      this.goToPlace();
    }
  }

  private receiveSnapshot(reader: Reader) {
    if (reader.u8() !== Msg.snapshot) return;
    // the number of the tick
    reader.u32();
    this.self = readSelf(reader);
    const now = performance.now();
    if (this.lastSnapshotAt) this.gaps.push(now - this.lastSnapshotAt);
    this.lastSnapshotAt = now;
    this.snapshots++;
  }

  private goToPlace() {
    const angle = Math.random() * 2 * Math.PI;
    const radius = Math.random() * 60;
    this.send({ t: 'dev', set: { energy: 100, heat: 36 }, ...this.choosePosition(angle, radius) });
  }

  private choosePosition(angle: number, radius: number) {
    if (this.place === 'comb') return { cell: FIRST_CELL + Math.floor(Math.random() * CELL_COUNT) };
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (this.place === 'meadow') return { tp: [x * 9, 60, -300 + z * 9] };
    return { tp: [entrance[0] + x, entrance[1] + 10 + Math.random() * 20, entrance[2] + 30 + z] };
  }
}
