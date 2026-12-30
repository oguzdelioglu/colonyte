// The square of a QR code: draws the fixed patterns, places the data and applies the mask.

/** Side of a finder pattern with its light border, measured from its middle. */
const FINDER_REACH = 4;
const TIMING_LINE = 6;
/** From this version on the version number is part of the code. */
const FIRST_VERSION_WITH_NUMBER = 7;

/** The standard masks. A dark mask module inverts the module of the data. */
const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Points for features that make a code hard to read. */
const RUN_LENGTH = 5;
const RUN_PENALTY = 3;
const SQUARE_PENALTY = 3;
const FALSE_FINDER_PENALTY = 40;
const FALSE_FINDERS = ['10111010000', '00001011101'];

const bitAt = (value: number, index: number) => ((value >>> index) & 1) === 1;

const createGrid = (size: number) => Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

export class QrMatrix {
  /** Rows of modules, dark ones are true. */
  readonly modules: boolean[][];
  private readonly version: number;
  private readonly size: number;
  /** Modules that belong to a pattern and not to the data. */
  private readonly isFixed: boolean[][];

  constructor(version: number) {
    this.version = version;
    this.size = version * 4 + 17;
    this.modules = createGrid(this.size);
    this.isFixed = createGrid(this.size);
    this.drawTimingLines();
    this.drawFinders();
    if (version > 1) this.drawAlignmentPatterns();
    if (version >= FIRST_VERSION_WITH_NUMBER) this.drawVersion();
    // Reserves the place; the mask is known only later.
    this.drawFormat(0);
  }

  private setFixed(x: number, y: number, isDark: boolean) {
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) return;
    this.modules[y]![x] = isDark;
    this.isFixed[y]![x] = true;
  }

  private drawTimingLines() {
    for (let i = 0; i < this.size; i++) {
      this.setFixed(TIMING_LINE, i, i % 2 === 0);
      this.setFixed(i, TIMING_LINE, i % 2 === 0);
    }
  }

  private drawFinders() {
    const near = 3;
    const far = this.size - 4;
    this.drawFinder(near, near);
    this.drawFinder(far, near);
    this.drawFinder(near, far);
  }

  private drawFinder(centerX: number, centerY: number) {
    for (let y = -FINDER_REACH; y <= FINDER_REACH; y++) {
      for (let x = -FINDER_REACH; x <= FINDER_REACH; x++) {
        const ring = Math.max(Math.abs(x), Math.abs(y));
        this.setFixed(centerX + x, centerY + y, ring !== 2 && ring !== 4);
      }
    }
  }

  private drawAlignmentPatterns() {
    const positions = this.alignmentPositions();
    const last = positions.length - 1;
    positions.forEach((x, i) => {
      positions.forEach((y, j) => {
        const isAtFinder = (i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0);
        if (!isAtFinder) this.drawAlignmentPattern(x, y);
      });
    });
  }

  private alignmentPositions(): number[] {
    const count = Math.floor(this.version / 7) + 2;
    const step = Math.ceil((this.version * 4 + 4) / (count * 2 - 2)) * 2;
    const positions = [6];
    for (let position = this.size - 7; positions.length < count; position -= step) positions.splice(1, 0, position);
    return positions;
  }

  private drawAlignmentPattern(centerX: number, centerY: number) {
    for (let y = -2; y <= 2; y++) {
      for (let x = -2; x <= 2; x++) {
        this.setFixed(centerX + x, centerY + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
      }
    }
  }

  /** The version number with its own error correction, at two finders. */
  private drawVersion() {
    let remainder = this.version;
    for (let i = 0; i < 12; i++) remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25);
    const bits = (this.version << 12) | remainder;
    for (let i = 0; i < 18; i++) {
      const isDark = bitAt(bits, i);
      const far = this.size - 11 + (i % 3);
      const near = Math.floor(i / 3);
      this.setFixed(far, near, isDark);
      this.setFixed(near, far, isDark);
    }
  }

  /** Level of the error correction (M is 0) and mask, twice and with their own error correction. */
  private drawFormat(mask: number) {
    let remainder = mask;
    for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
    const bits = ((mask << 10) | remainder) ^ 0x5412;
    // Around the finder at the upper left.
    for (let i = 0; i <= 5; i++) this.setFixed(8, i, bitAt(bits, i));
    this.setFixed(8, 7, bitAt(bits, 6));
    this.setFixed(8, 8, bitAt(bits, 7));
    this.setFixed(7, 8, bitAt(bits, 8));
    for (let i = 9; i < 15; i++) this.setFixed(14 - i, 8, bitAt(bits, i));
    // Divided between the other two finders.
    for (let i = 0; i < 8; i++) this.setFixed(this.size - 1 - i, 8, bitAt(bits, i));
    for (let i = 8; i < 15; i++) this.setFixed(8, this.size - 15 + i, bitAt(bits, i));
    this.setFixed(8, this.size - 8, true);
  }

  /** Fills the free modules in columns of two, from the right, alternately upward and downward. */
  placeData(bytes: number[]) {
    const bitCount = bytes.length * 8;
    let index = 0;
    for (let right = this.size - 1; right >= 1; right -= 2) {
      // The vertical timing line takes a whole column.
      if (right === TIMING_LINE) right = TIMING_LINE - 1;
      const isUpward = ((right + 1) & 2) === 0;
      for (let row = 0; row < this.size; row++) {
        const y = isUpward ? this.size - 1 - row : row;
        for (let x = right; x > right - 2; x--) {
          if (this.isFixed[y]![x] || index >= bitCount) continue;
          this.modules[y]![x] = bitAt(bytes[index >>> 3]!, 7 - (index & 7));
          index++;
        }
      }
    }
  }

  /** Applies the mask that gives the most readable code. */
  applyBestMask() {
    let best = 0;
    let lowestPenalty = Infinity;
    for (let mask = 0; mask < MASKS.length; mask++) {
      this.toggleMask(mask);
      this.drawFormat(mask);
      const penalty = this.penalty();
      if (penalty < lowestPenalty) {
        lowestPenalty = penalty;
        best = mask;
      }
      this.toggleMask(mask);
    }
    this.toggleMask(best);
    this.drawFormat(best);
  }

  /** Doing it twice restores the data. */
  private toggleMask(mask: number) {
    const isInverted = MASKS[mask]!;
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (!this.isFixed[y]![x] && isInverted(x, y)) this.modules[y]![x] = !this.modules[y]![x];
      }
    }
  }

  private penalty(): number {
    let total = 0;
    for (let i = 0; i < this.size; i++) {
      const row = this.modules[i]!;
      const column = this.modules.map((other) => other[i]!);
      total += linePenalty(row) + linePenalty(column);
    }
    return total + this.squarePenalty() + this.balancePenalty();
  }

  /** Squares of 2×2 modules in one colour. */
  private squarePenalty(): number {
    const { modules } = this;
    let total = 0;
    for (let y = 1; y < this.size; y++) {
      for (let x = 1; x < this.size; x++) {
        const color = modules[y]![x];
        const isSquare =
          color === modules[y]![x - 1] && color === modules[y - 1]![x] && color === modules[y - 1]![x - 1];
        if (isSquare) total += SQUARE_PENALTY;
      }
    }
    return total;
  }

  /** Ten points for every step of 5 % away from an equal number of dark and light modules. */
  private balancePenalty(): number {
    const dark = this.modules.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
    return Math.floor(Math.abs((dark * 20) / (this.size * this.size) - 10)) * 10;
  }
}

/** Long runs of one colour, and parts that look like a finder pattern. */
function linePenalty(line: boolean[]): number {
  let total = 0;
  let run = 0;
  let previous: boolean | null = null;
  for (const color of line) {
    run = color === previous ? run + 1 : 1;
    previous = color;
    if (run === RUN_LENGTH) total += RUN_PENALTY;
    else if (run > RUN_LENGTH) total++;
  }
  const pattern = line.map((isDark) => (isDark ? '1' : '0')).join('');
  for (const finder of FALSE_FINDERS) {
    for (let at = pattern.indexOf(finder); at >= 0; at = pattern.indexOf(finder, at + 1)) total += FALSE_FINDER_PENALTY;
  }
  return total;
}
