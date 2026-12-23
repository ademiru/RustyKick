import assert from "node:assert/strict";
import { test } from "node:test";
import { best, rank } from "../src/shell/topbar/match.ts";
import { addNote, claimInbox, clearNotes, inbox, readNotes, unread } from "../src/state/inbox.ts";

const note = (id: string, kind: "live" | "mention" | "reward" = "mention") => ({ id, kind, title: id, text: null, slug: "a", image: null });

test("commands are found without Turkish letters, and the start of a word beats its middle", () => {
  assert.equal(rank("Çoklu izleme", "coklu"), 0);
  assert.equal(rank("Işık", "isik"), 0);
  assert.equal(rank("Tema: OLED", "oled"), 1);
  assert.equal(rank("Following", "low"), 2);
  assert.equal(rank("Clips", "x"), null);
  const names = ["Unplay", "Now play", "Player"];
  assert.deepEqual(best(names, (n) => [n], "PLAY", 5), ["Player", "Now play", "Unplay"]);
  assert.deepEqual(best(names, (n) => [n], "  ", 5), []);
});

test("one happening is listed once, stays capped and counts as new only until read", () => {
  clearNotes();
  addNote(note("a"), 1);
  addNote(note("a"), 2);
  addNote(note("seen"), 3, true);
  assert.deepEqual(inbox.get().inboxNotes.map((n) => [n.id, n.at]), [["seen", 3], ["a", 1]]);
  assert.equal(unread(inbox.get().inboxNotes), 1);
  readNotes();
  assert.equal(unread(inbox.get().inboxNotes), 0);
  for (let i = 0; i < 100; i++) addNote(note(`n${i}`), i);
  assert.equal(inbox.get().inboxNotes.length, 80);
  assert.equal(inbox.get().inboxNotes[0].id, "n99");
});

test("another account never sees the last one's mentions; signing back in keeps them", () => {
  clearNotes();
  claimInbox(1);
  addNote(note("mine"), 1);
  addNote(note("live", "live"), 2);
  claimInbox(null);
  claimInbox(1);
  assert.equal(inbox.get().inboxNotes.length, 2);
  claimInbox(2);
  assert.deepEqual(inbox.get().inboxNotes.map((n) => n.id), ["live"]);
});
