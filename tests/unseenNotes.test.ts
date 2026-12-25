import assert from "node:assert/strict";
import { test } from "node:test";
import { unseenNotes } from "../src/lib/unseenNotes.ts";

const notes = [{ version: "0.1.22" }, { version: "0.1.21" }, { version: "0.1.20" }];
const shown = (running: string, seen: string) => unseenNotes(notes, running, seen).map((n) => n.version);

test("an update shows its notes once", () => {
  assert.deepEqual(shown("0.1.22", "0.1.21"), ["0.1.22"]);
  assert.deepEqual(shown("0.1.22", "0.1.22"), []);
});

test("skipped versions are caught up on", () => {
  assert.deepEqual(shown("0.1.22", "0.1.20"), ["0.1.22", "0.1.21"]);
});

test("coming from a version without notes shows only the newest", () => {
  assert.deepEqual(shown("0.1.22", ""), ["0.1.22"]);
  assert.deepEqual(shown("0.1.22", "0.1.3"), ["0.1.22"]);
});

test("a build without notes of its own stays silent", () => {
  assert.deepEqual(shown("0.1.23", "0.1.22"), []);
});
