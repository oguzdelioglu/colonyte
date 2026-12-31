// How many players and visitors there were in the last day, one sample per minute. Numbers only, nobody can be recognised.
import type { HistorySample } from '../../shared/admin.ts';
import { countPlayers } from '../game/places.ts';
import type { Game } from '../game.ts';

const KEY = 'history';
const MAX_SAMPLES = 24 * 60;
const DAY_MS = 24 * 3600_000;

export class History {
  private readonly game: Game;
  private samples: HistorySample[];

  constructor(game: Game) {
    this.game = game;
    this.samples = game.store.world<HistorySample[]>(KEY) ?? [];
  }

  sample() {
    const { game } = this;
    this.samples.push([Date.now(), countPlayers(game), game.clients.size]);
    this.samples = this.list().slice(-MAX_SAMPLES);
  }
  list(): HistorySample[] {
    return this.samples.filter(([at]) => at > Date.now() - DAY_MS);
  }
  save() {
    this.game.store.setWorld(KEY, this.samples);
  }
}
