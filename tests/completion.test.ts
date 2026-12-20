import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggestions, insertChoice } from '../src/chat/completion.ts';

const log = ['Ada', 'Ali', 'ADA', 'Aylin'].map((username) => ({ m: { user: { username } }, deleted: username === 'Aylin' }));
const emotes = [{ id: 1, name: 'Hey', src: 'hey.png', subscribersOnly: false }];

test('mentions prefer recent speakers, skip deleted entries and deduplicate case-insensitively', () => {
  assert.deepEqual(suggestions('selam @a', 8, log, emotes)?.choices.map(c => c.value), ['@ADA', '@Ali']);
});

test('emote completion preserves following words and spacing, including at a Unicode caret', () => {
  const text = 'gün :he son';
  const match = suggestions(text, 7, log, emotes)!;
  assert.equal(match.choices[0].image, 'hey.png');
  assert.deepEqual(insertChoice(text, match.start, 7, match.choices[0].value), { text: 'gün Hey son', caret: 8 });
  assert.deepEqual(insertChoice('@a', 0, 2, '@Ada'), { text: '@Ada ', caret: 5 });
});

test('do not intercept Enter inside URLs, email addresses or unfinished edits within a word', () => {
  for (const s of ['someone@a', 'https://test/:he', '12:he', ':']) assert.equal(suggestions(s, s.length, log, emotes), null);
  assert.equal(suggestions('@ali', 2, log, emotes), null);
});
