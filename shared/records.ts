// The best results of all finished lives of a player. The life card says what was beaten and how much was missing.
import { Kind } from './constants.ts';

export type RecordName = 'age' | 'duty' | 'flowers' | 'feed' | 'prey' | 'hunt';
export type Results = Partial<Record<RecordName, number>>;

/** One comparison. best: the record before this life, 0 when there was none. */
export interface RecordLine {
  k: RecordName;
  v: number;
  best: number;
}

/** What is compared, the most meaningful first. The names are those of the counters of a life. */
const BEE_RECORDS: readonly RecordName[] = ['duty', 'flowers', 'feed', 'hunt', 'age'];
const HORNET_RECORDS: readonly RecordName[] = ['duty', 'prey', 'hunt', 'age'];

const MAX_LINES = 3;
const MAX_BROKEN = 2;
/** A record of which this share was reached was within reach. */
const NEAR = 0.6;

const isBroken = ({ v, best }: RecordLine) => v > best;
const shareOf = ({ v, best }: RecordLine) => v / best;

/** Broken records, then those that were nearly reached. When nothing was near, the nearest one is told all the same. */
export function compareWithRecords(kind: number, life: Results, records: Results): RecordLine[] {
  const names = kind === Kind.hornet ? HORNET_RECORDS : BEE_RECORDS;
  const lines = names.map((k): RecordLine => ({ k, v: life[k] ?? 0, best: records[k] ?? 0 })).filter(({ v }) => v > 0);
  const broken = lines.filter(isBroken).slice(0, MAX_BROKEN);
  const missed = lines.filter((line) => !isBroken(line)).sort((a, b) => shareOf(b) - shareOf(a));
  const near = missed.filter((line) => shareOf(line) >= NEAR);
  const result = [...broken, ...near].slice(0, MAX_LINES);
  return result.length ? result : missed.slice(0, 1);
}

export function raiseRecords(records: Results, life: Results): Results {
  const raised = { ...records };
  for (const [name, value] of Object.entries(life) as [RecordName, number][])
    raised[name] = Math.max(raised[name] ?? 0, value);
  return raised;
}
