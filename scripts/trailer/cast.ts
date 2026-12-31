// The supporting cast: real players with names, who connect like everybody else and play their roles for the camera.
import { WebSocket } from 'ws';
import {
  Msg,
  type NetInput,
  PROTOCOL,
  Reader,
  readSelf,
  type SelfState,
  Writer,
  writeInput,
} from '../../shared/protocol.ts';

/** Inputs per second. */
const INPUT_RATE = 30;
const MAX_SEQUENCE = 65535;

/** What an actor does at a moment: wish to move (-1..1 per axis) and pressed buttons. */
export interface Moves {
  x: number;
  y: number;
  z: number;
  buttons?: number;
  /** Direction of the view; default: that of the movement. */
  yaw?: number;
  /** Upwards, in radians. */
  pitch?: number;
}
export type Role = (seconds: number, self: SelfState) => Moves;

const STANDING: Role = () => ({ x: 0, y: 0, z: 0 });

export class Actor {
  readonly name: string;
  self: SelfState | null = null;
  /** Number of its body in the world. */
  id = 0;
  /** Called with every message that is not a picture of the world. */
  onMessage: (message: Record<string, unknown>) => void = () => {};
  role: Role = STANDING;
  private readonly socket: WebSocket;
  private readonly writer = new Writer(64);
  private sequence = 0;
  private seconds = 0;
  private nextInputIn = 0;

  private constructor(name: string, address: string) {
    this.name = name;
    this.socket = new WebSocket(address);
    this.socket.binaryType = 'nodebuffer';
  }

  /** Connects a player and waits until it is in the world. */
  static async enter(name: string, address: string, kind = 0): Promise<Actor> {
    const actor = new Actor(name, address);
    const { socket } = actor;
    await new Promise<void>((resolve, reject) => {
      socket.on('error', reject);
      socket.on('open', () => actor.send({ t: 'join', name, kind, lang: 'en', v: PROTOCOL }));
      socket.on('message', (data: Buffer, isBinary: boolean) => {
        if (isBinary) actor.receive(new Reader(data));
        else if (actor.hear(JSON.parse(String(data)))) resolve();
      });
    });
    return actor;
  }

  send(message: object) {
    this.socket.send(JSON.stringify(message));
  }

  /** Development commands, see server/game/dev-commands.ts. */
  command(options: object) {
    this.send({ t: 'dev', ...options });
  }

  signal(number: number) {
    this.send({ t: 'sig', k: number });
  }

  /** Lets some time pass, in seconds of the game. */
  play(seconds: number) {
    this.seconds += seconds;
    this.nextInputIn -= seconds;
    if (this.nextInputIn > 0 || !this.self || this.socket.readyState !== WebSocket.OPEN) return;
    this.nextInputIn = Math.max(0, this.nextInputIn + 1 / INPUT_RATE);
    const {
      x,
      y,
      z,
      buttons = 0,
      pitch = 0,
      yaw = Math.hypot(x, z) > 0.01 ? Math.atan2(-x, -z) : 0,
    } = this.role(this.seconds, this.self);
    this.sequence = (this.sequence + 1) & MAX_SEQUENCE;
    const input: NetInput = { seq: this.sequence, wx: x, wy: y, wz: z, yaw, pitch, btn: buttons };
    this.writer.reset();
    writeInput(this.writer, input);
    this.socket.send(this.writer.done().slice());
  }

  leave() {
    this.socket.terminate();
  }

  /** Returns whether the message is the welcome to the world. */
  private hear(message: Record<string, unknown>): boolean {
    const isWelcome = message.t === 'welcome';
    if (isWelcome) this.id = Number(message.id);
    this.onMessage(message);
    return isWelcome;
  }

  private receive(reader: Reader) {
    if (reader.u8() !== Msg.snapshot) return;
    reader.u32();
    this.self = readSelf(reader);
  }
}
