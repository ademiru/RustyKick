import assert from "node:assert/strict";
import { test } from "node:test";
import type { Row } from "../src/state/chat.ts";
import { quietRows } from "../src/chat/quiet.ts";

function message(id: string, username: string, second: number, text: string, emotes = 0): Extract<Row, {kind: "msg"}> {
  const tokens = Array.from({length: emotes}, () => ({emote: {id: 3, name: "Hey", src: ""}}));
  return {kind: "msg", id, odd: false, m: {id, at: new Date(second * 1000).toISOString(),
    user: {id: 1, username, slug: username, color: null}, tokens: [{text}, ...tokens], badges: [], replyTo: null}};
}

test("collapse a sender's repeats without silencing other viewers or starving an ongoing discussion", () => {
  const rows = [message("1", "a", 0, "one two"), message("2", "a", 10, " ONE  TWO "), message("3", "b", 11, "one two"), message("4", "a", 15, "one two")];
  assert.deepEqual(quietRows(rows, () => false).map(r => r.id), ["1", "3", "4"]);
});

test("emote walls spare normal reactions, text, protected users, replies and system notices", () => {
  const reply = message("reply", "a", 6, "", 5);
  reply.m.replyTo = {id: "x", user: "b", text: "question"};
  const rows: Row[] = [message("reaction", "a", 1, "", 4), message("spam", "a", 2, " ", 5),
    message("comment", "b", 3, "hello", 6), message("friend", "c", 4, "", 9), reply, {kind: "sys", id: "notice", text: "Ban"}];
  assert.deepEqual(quietRows(rows, m => m.user.username === "c").map(r => r.id), ["reaction", "comment", "friend", "reply", "notice"]);
});
