import type { Emote } from "../api/types";

export type Choice = { value: string; image?: string; hint?: string };
type Entry = { deleted: boolean; m: { user: { username: string } } };

/** Only complete the token ending at the caret. Never rewrite a URL or email. */
export function suggestions(text: string, caret: number, entries: Entry[], emotes: Iterable<Emote>) {
  if (caret <= 0 || (caret < text.length && !/\s/.test(text[caret]))) return null;
  const match = /(?:^|\s)([@:])([^\s@:]*?)$/.exec(text.slice(0, caret));
  if (!match) return null;
  const query = match[2].toLowerCase();
  const choices: Choice[] = [];
  if (match[1] === "@") {
    const seen = new Set<string>();
    for (let i = entries.length - 1; i >= 0 && choices.length < 5; i--) {
      if (entries[i].deleted) continue;
      const name = entries[i].m.user.username;
      const key = name.toLowerCase();
      if (seen.has(key) || !key.startsWith(query)) continue;
      seen.add(key);
      choices.push({ value: `@${name}` });
    }
    // A name typed in full needs no completing, so Enter sends right away.
    if (choices.length === 1 && choices[0].value.length === query.length + 1) return null;
  } else {
    if (!query) return null;
    for (const e of emotes) {
      if (e.name.toLowerCase().startsWith(query)) choices.push({ value: e.name, image: e.src });
      if (choices.length === 5) break;
    }
  }
  return choices.length ? { start: caret - match[2].length - 1, choices } : null;
}

/** Moderator commands, while the first word is still being typed. */
export function commandChoices(text: string, caret: number, commands: readonly (readonly [string, string])[]) {
  if (caret !== text.length || !/^\/\w*$/.test(text)) return null;
  const choices: Choice[] = commands.filter(([name]) => name.startsWith(text.toLowerCase()) && name !== text.toLowerCase())
    .map(([value, hint]) => ({ value, hint }));
  return choices.length ? { start: 0, choices } : null;
}

export function insertChoice(text: string, start: number, end: number, value: string) {
  const head = text.slice(0, start) + value;
  const tail = text.slice(end);
  const space = /^\s/.test(tail) ? "" : " ";
  return { text: head + space + tail, caret: head.length + 1 };
}
