import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatLock } from '../src/chat/access.ts';

const now = Date.parse('2026-12-20T12:00:00Z');
const open = { slow: null, followersOnly: null, subscribersOnly: false, emotesOnly: false };
const me = { followingSince: null, subscription: null, subscribedSince: null, subscriptionEnds: null, subscribedMonths: 0,
  giftedSubs: 0, kicks: 0, broadcaster: false, moderator: false, ban: null };

test('chat modes lock in the order kick.com uses', () => {
  assert.equal(chatLock(open, me, now), null);
  assert.deepEqual(chatLock({ ...open, subscribersOnly: true, followersOnly: 0 }, me, now), { kind: 'subscribers' });
  assert.deepEqual(chatLock({ ...open, followersOnly: 0 }, me, now), { kind: 'followers' });
  assert.equal(chatLock({ ...open, subscribersOnly: true }, { ...me, subscription: 'gift' }, now), null);
});

test('a recent follow waits out the minimum; moderators and unknown standings are never locked', () => {
  const modes = { ...open, followersOnly: 10 };
  const recent = { ...me, followingSince: '2026-12-20T11:55:00Z' };
  assert.deepEqual(chatLock(modes, recent, now), { kind: 'followAge', minutes: 10, until: now + 5 * 60_000 });
  assert.equal(chatLock(modes, recent, now + 5 * 60_000), null);
  assert.equal(chatLock({ ...modes, subscribersOnly: true }, { ...me, moderator: true }, now), null);
  assert.equal(chatLock(modes, undefined, now), null);
});
