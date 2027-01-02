// Decoy: a strong animal looks at one of the two, and the other one stings. Hits count only while it is busy with the mate.
// In an adventure a mantis comes when there is no animal.
import type { Chapter } from '../../shared/adventures.ts';
import { type Job, Kind } from '../../shared/constants.ts';
import { DECOY } from '../../shared/joint.ts';
import { WILD } from '../../shared/wild.ts';
import { gatheringObstacle, openFields } from '../duty/conditions.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { type Assignment, Joint, otherSeat, type Seat } from './types.ts';

const PREY_OF_BEES = [Kind.mantis, Kind.lizard];
const PREY_OF_HORNETS = [Kind.dragonfly, Kind.mantis];

const findAnimal = (game: Game, entity: Entity) =>
  game.wild.nearest(entity.isHornet ? PREY_OF_HORNETS : PREY_OF_BEES, entity);

const keyOf = ({ kind }: Entity) => WILD[kind]!.key as keyof typeof DECOY.hits;

/** A mantis in one of the fields that are in bloom. Null: there is no free place for it right now. */
function summonMantis({ wild, rng }: Game, fields: number[]): Entity | null {
  while (fields.length) {
    const [zone] = fields.splice(rng.int(fields.length), 1);
    const beast = wild.spawn(Kind.mantis, zone!);
    if (beast) return beast.animal;
  }
  return null;
}

export class Decoy extends Joint {
  readonly k = 'decoy';
  readonly goal: number;
  private animal: Entity | null;
  /** Whom the animal is after, and until when that counts. */
  private victim: Seat | null = null;
  private victimUntil = 0;

  constructor(...setup: ConstructorParameters<typeof Joint>) {
    super(...setup);
    const { game, members } = this;
    this.animal = findAnimal(game, members[0]) ?? summonMantis(game, openFields(game));
    this.goal = this.animal ? DECOY.hits[keyOf(this.animal)] : DECOY.hits.mantis;
  }

  static obstacle(game: Game, one: Entity, _two: Entity, chapter?: Chapter) {
    return gatheringObstacle(game) ?? (chapter || findAnimal(game, one) ? null : 'animal');
  }

  override step() {
    const { time, wild } = this.game;
    const target = this.animal && wild.beastOf(this.animal)?.target;
    const seat = target ? this.members.indexOf(target) : -1;
    if (seat >= 0) {
      this.victim = seat as Seat;
      this.victimUntil = time + DECOY.attention;
    } else if (time > this.victimUntil) this.victim = null;
  }

  override onDeed(seat: Seat, deed: string) {
    if (!this.animal) return;
    const key = keyOf(this.animal);
    const isOurs = this.animal.hitters.get(this.members[seat]) === this.game.time;
    if (deed === key) this.n = this.goal;
    else if (deed === `hit:${key}` && isOurs && this.victim === otherSeat(seat)) this.n++;
  }

  /** When the animal is gone, another one of the same kind will do. */
  override review(): boolean {
    const { game, animal } = this;
    if (animal?.alive && !animal.gone) return true;
    const next = game.wild.nearest(animal?.kind ?? Kind.mantis, this.members[0]);
    this.animal = next ?? (this.chapter ? summonMantis(game, openFields(game)) : null);
    return this.animal !== null || !!this.chapter;
  }

  partOf(seat: Seat): Assignment {
    const foe = this.animal ?? undefined;
    if (this.victim === null) return { part: 'near', foe };
    return { part: this.victim === seat ? 'lure' : 'strike', foe };
  }

  jobOf(): Job {
    return 'guard';
  }
}
