import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countedAddress } from '../../client/src/usage/address.ts';
import { browserName, systemName } from '../../client/src/usage/device.ts';
import { timeOrderedId } from '../../client/src/usage/time-ordered-id.ts';

const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1';
const MAC_OPERA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 OPR/120.0';
const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';

test('a counted address carries campaigns, but no invitation code and no other values', () => {
  const address = 'https://colonyte.com/?with=SECRET&utm_source=x&auto=Name#part';
  assert.equal(countedAddress(address), 'https://colonyte.com/?utm_source=x');
  assert.equal(countedAddress('https://colonyte.com/guide/?q=1'), 'https://colonyte.com/guide/');
});

test('the number of a session is a UUID of version 7 that begins with the time', () => {
  const id = timeOrderedId(0x0190abcdef12, '11111111-2222-4333-a444-555555555555');
  assert.equal(id, '0190abcd-ef12-7333-a444-555555555555');
  assert.match(timeOrderedId(), /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
});

test('browser and system are told apart although they carry the names of others', () => {
  assert.deepEqual([browserName(IPHONE_CHROME), systemName(IPHONE_CHROME)], ['Chrome', 'iOS']);
  assert.deepEqual([browserName(MAC_OPERA), systemName(MAC_OPERA)], ['Opera', 'Mac OS X']);
  assert.equal(browserName(MAC_SAFARI), 'Safari');
  assert.deepEqual([browserName(''), systemName('')], ['Other', 'Other']);
});
