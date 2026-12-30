// Karekodun kendisi tarayıcıdaki okuyucuyla e2e'de çözülür; burada yapı ve sürüm sınırları denenir.

import assert from 'node:assert/strict';
import test from 'node:test';
import { qr } from '../../client/src/ui/qr.ts';

test('karekod: boyut, köşe desenleri ve sınır', () => {
  for (const [n, size] of [
    [10, 21],
    [14, 21],
    [15, 25],
    [42, 29],
    [43, 33],
    [84, 37],
    [213, 57],
  ] as const) {
    const m = qr('a'.repeat(n))!;
    assert.equal(m.length, size, `${n} bayt`);
    for (const [x, y] of [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ] as const) {
      for (let i = 0; i < 7; i++) assert.ok(m[y]![x + i] && m[y + 6]![x + i] && m[y + i]![x] && m[y + i]![x + 6]);
      assert.ok(!m[y + 1]![x + 1] && m[y + 3]![x + 3]);
    }
    assert.ok(m[size - 8]![8], 'sabit koyu modül');
  }
  assert.equal(qr('a'.repeat(214)), null);
});
