// The weeks of the honey league. At the end of each one its best players and families are written down, and the best
// player wears a crown until the next one is over.
import { Kind } from '../../shared/constants.ts';
import { MIN_POINTS } from '../../shared/ranking.ts';
import { BEST_PLACES, type Champion } from '../../shared/results.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { currentWeek, mainKindOf } from '../ranking.ts';
import { award, tellResults } from './results.ts';

/** Where the number of the last closed week is stored. */
const KEY = 'week';

export class Weeks {
  /** number of the last week that is over and written down */
  closed: number;
  /** the account that wears the crown, '' when nobody does */
  private champion = '';
  private readonly game: Game;

  constructor(game: Game) {
    this.game = game;
    // at the very first start nobody knows how the last week has ended
    this.closed = game.store.world<number>(KEY) ?? currentWeek() - 1;
    this.step();
    this.remember();
  }

  /** At the beginning of every tick, before anybody earns points for the next week. */
  step() {
    const last = currentWeek() - 1;
    if (last > this.closed) this.closeUntil(last);
  }

  /** `last`: number of the week that has just ended. The ones before it have ended while no server was running. */
  closeUntil(last: number) {
    for (let no = this.closed + 1; no <= last; no++) this.writeDown(no);
    this.closed = last;
    this.remember();
    for (const entity of this.game.owned.values()) this.crown(entity);
    const best = this.winner();
    if (best) this.game.chat.tell('champion', best.name);
    tellResults(this.game, 'week', last);
  }

  private remember() {
    const { store } = this.game;
    store.setWorld(KEY, this.closed);
    this.champion = store.hall.winnerOf('week', this.closed);
  }

  private writeDown(no: number) {
    const { store, owned, families } = this.game;
    // the players of this moment have not begun the new week yet: these are their points of the old one
    for (const { owner } of owned.values()) if (owner) store.put(owner.id, owner.profile);
    families.save();
    const ofFamilies = store.families.best(no, BEST_PLACES);
    store.hall.add(
      'family',
      no,
      ofFamilies.map(({ id, weekPoints }) => ({ id: String(id), kind: 0, points: weekPoints })),
    );
    const players = store.finishersOf(no, MIN_POINTS).map(({ id, points }, index) => {
      // only the best ones are shown with their side
      const tallies = index < BEST_PLACES ? store.get(id)?.meta.tally : undefined;
      return { id, points, kind: tallies ? mainKindOf(tallies.week) : Kind.bee };
    });
    award(this.game, 'week', no, players);
  }

  /** The best player of last week, or null. */
  winner(): Champion | null {
    const [best] = this.game.store.hall.best('week', this.closed, this.closed);
    if (best?.place !== 1) return null;
    const { place, name, kind, points } = best;
    return { place, name, kind, points };
  }

  /** The account of a player is deleted. Until the week is over nobody else wears the crown. */
  erase(account: string) {
    if (this.champion === account) this.champion = '';
  }

  isChampion(account: string): boolean {
    return !!account && account === this.champion;
  }
  /** Gives the crown to whoever has earned it, or takes it away. */
  crown(entity: Entity) {
    entity.isChampion = this.isChampion(entity.owner?.id ?? '');
  }
}
