import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ulid } from '../src/lib/ulid.ts';

test('ulid encodes the time like the spec and never repeats', () => {
  assert.equal(ulid(1469918176385).slice(0, 10), '01ARYZ6S41');
  assert.match(ulid(), /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
  assert.notEqual(ulid(1), ulid(1));
});
