// Decoy: a strong animal looks at one of the two, and the other one stings. Hits count only while it is busy with the mate.
import { type Job, Kind } from '../../shared/constants.ts';
import { DECOY } from '../../shared/joint.ts';
import { WILD } from '../../shared/wild.ts';
import { gatheringObstacle } from '../duty/conditions.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { type Assignment, Joint, otherSeat, type Pair, type Seat } from './types.ts';

const PREY_OF_BEES = [Kind.mantis, Kind.lizard];
const PREY_OF_HORNETS = [Kind.dragonfly, Kind.mantis];

const findAnimal = (game: Game, entity: Entity) =>
  game.wild.nearest(entity.isHornet ? PREY_OF_HORNETS : PREY_OF_BEES, entity);

const keyOf = ({ kind }: Entity) => WILD[kind]!.key as keyof typeof DECOY.hits;

export class Decoy extends Joint {
  readonly k = 'decoy';
  readonly goal: number;
  private animal: Entity;
  /** Whom the animal is after, and until when that counts. */
  private victim: Seat | null = null;
  private victimUntil = 0;

  constructor(game: Game, members: Pair) {
    super(game, members);
    this.animal = findAnimal(game, members[0])!;
    this.goal = DECOY.hits[keyOf(this.animal)];
  }

  static obstacle(game: Game, one: Entity) {
    return gatheringObstacle(game) ?? (findAnimal(game, one) ? null : 'animal');
  }

  override step() {
    const { time, wild } = this.game;
    const target = wild.beastOf(this.animal)?.target;
    const seat = target ? this.members.indexOf(target) : -1;
    if (seat >= 0) {
      this.victim = seat as Seat;
      this.victimUntil = time + DECOY.attention;
    } else if (time > this.victimUntil) this.victim = null;
  }

  override onDeed(seat: Seat, deed: string) {
    const key = keyOf(this.animal);
    const isOurs = this.animal.hitters.get(this.members[seat]) === this.game.time;
    if (deed === key) this.n = this.goal;
    else if (deed === `hit:${key}` && isOurs && this.victim === otherSeat(seat)) this.n++;
  }

  /** When the animal is gone, another one of the same kind will do. */
  override review(): boolean {
    if (this.animal.alive && !this.animal.gone) return true;
    const next = this.game.wild.nearest(this.animal.kind, this.members[0]);
    if (next) this.animal = next;
    return next !== null;
  }

  partOf(seat: Seat): Assignment {
    const foe = this.animal;
    if (this.victim === null) return { part: 'near', foe };
    return { part: this.victim === seat ? 'lure' : 'strike', foe };
  }

  jobOf(): Job {
    return 'guard';
  }
}
