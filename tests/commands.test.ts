import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commandChoices } from '../src/chat/completion.ts';

test('commands are offered only while the first word is typed', () => {
  const list = [['/ban', 'x'], ['/timeout', 'y']] as const;
  assert.deepEqual(commandChoices('/t', 2, list)?.choices.map((c) => c.value), ['/timeout']);
  for (const s of ['/ban', '/ban @a', 'a /t']) assert.equal(commandChoices(s, s.length, list), null);
});
