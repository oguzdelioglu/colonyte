// Error correction of QR codes: Reed-Solomon codes over the field GF(256).

/** The polynomial that defines the field: x⁸ + x⁴ + x³ + x² + 1. */
const FIELD_POLYNOMIAL = 0x11d;

function multiply(a: number, b: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >>> 7) * FIELD_POLYNOMIAL);
    product ^= ((b >>> bit) & 1) * a;
  }
  return product;
}

/** Coefficients of the polynomial by which the data is divided, without the leading 1. */
export function createDivisor(degree: number): number[] {
  const coefficients = new Array<number>(degree).fill(0);
  coefficients[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      coefficients[j] = multiply(coefficients[j]!, root);
      if (j + 1 < degree) coefficients[j]! ^= coefficients[j + 1]!;
    }
    root = multiply(root, 2);
  }
  return coefficients;
}

/** The error correction bytes of a block. */
export function errorCorrection(data: number[], divisor: number[]): number[] {
  const remainder = divisor.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ remainder.shift()!;
    remainder.push(0);
    divisor.forEach((coefficient, i) => {
      remainder[i]! ^= multiply(coefficient, factor);
    });
  }
  return remainder;
}
