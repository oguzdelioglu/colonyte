// Structure and size limits of the QR code. That a reader can decode it is not tested here.

import assert from 'node:assert/strict';
import test from 'node:test';
import { qr } from '../../client/src/ui/qr.ts';

const FINDER_SIZE = 7;

/** The square mark in a corner: a dark frame, a light ring and a dark centre. */
function assertFinderPattern(modules: ReturnType<typeof qr> & object, left: number, top: number) {
  const isDark = (x: number, y: number) => Boolean(modules[top + y]![left + x]);
  const last = FINDER_SIZE - 1;
  for (let i = 0; i < FINDER_SIZE; i++)
    assert.ok(isDark(i, 0) && isDark(i, last) && isDark(0, i) && isDark(last, i), 'frame');
  assert.ok(!isDark(1, 1) && isDark(3, 3), 'ring and centre');
}

test('QR code: size, finder patterns and limit', () => {
  for (const [bytes, size] of [
    [10, 21],
    [14, 21],
    [15, 25],
    [42, 29],
    [43, 33],
    [84, 37],
    [213, 57],
  ] as const) {
    const modules = qr('a'.repeat(bytes))!;
    assert.equal(modules.length, size, `${bytes} bytes`);
    assertFinderPattern(modules, 0, 0);
    assertFinderPattern(modules, size - FINDER_SIZE, 0);
    assertFinderPattern(modules, 0, size - FINDER_SIZE);
    assert.ok(modules[size - 8]![8], 'the module that is always dark');
  }
  assert.equal(qr('a'.repeat(214)), null);
});
