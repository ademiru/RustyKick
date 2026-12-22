import assert from "node:assert/strict";
import { test } from "node:test";
import type { LiveCard } from "../src/api/types.ts";
import { NO_FILTERS, type Context } from "../src/browse/filters.ts";
import { smallChannels } from "../src/browse/smallChannels.ts";

const ctx: Context = { now: Date.UTC(2026, 11, 21), query: "", followed: new Set(["known"]), average: () => 8 };
const card = (slug: string, viewers: number, patch: Partial<LiveCard> = {}): LiveCard => ({
  slug, name: slug, title: "", viewers, viewersHidden: false, language: "tr", mature: false,
  category: null, avatar: null, thumbnail: null, startedAt: new Date(ctx.now).toISOString(), ...patch,
});

test("a low average cannot reveal hidden counts or admit currently large streams", () => {
  const items = [card("large", 101), card("hidden", 5, { viewersHidden: true }), card("small", 100)];
  const result = smallChannels(items, { ...NO_FILTERS, average: true, max: 10 }, ctx, () => true, []);
  assert.deepEqual(result.map((c) => c.slug), ["small"]);
});

test("small channels respect visibility, language and discovery filters without repeating featured streams", () => {
  const items = [card("featured", 5), card("blocked", 5), card("unknown", 5, { language: null }),
    card("other", 5, { language: "en" }), card("known", 5), card("mature", 5, { mature: true }),
    card("quiet", 0), card("new", 5), card("new", 5)];
  const result = smallChannels(items, { ...NO_FILTERS, langs: ["tr"], follow: "new", mature: "hide" },
    ctx, (c) => c.slug !== "blocked", [items[0]]);
  assert.deepEqual(result.map((c) => c.slug), ["new"]);
});
