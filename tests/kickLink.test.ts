import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHandoff, parseKickLink } from "../src/lib/kickLink.ts";

const CLIP = "clip_01M7QZ864DK0K76T3Q16X01S9B";
const VOD = "01a2860c-f5b0-7acd-9379-5dc46be9efbe";

/** The target without its address. */
const to = (text: string) => {
  const target = parseKickLink(text);
  if (!target) return null;
  const { url: _, ...rest } = target;
  return rest.kind === "page" ? rest.route : rest;
};

test("a channel opens however its address is written", () => {
  const xqc = { name: "channel", slug: "xqc" };
  for (const text of ["https://kick.com/xqc", "http://www.kick.com/xqc/", "kick.com/XQC", "https://m.kick.com/xqc?ref=share#x", "https://player.kick.com/xqc",
    "https://kick.com/xqc/about", "https://kick.com/xqc/videos", "https://kick.com/popout/xqc/chat", " (https://kick.com/xqc). ", "https://kick.com/xqc!"]) {
    assert.deepEqual(to(text), xqc, text);
  }
});

test("broadcasts and clips are told apart from their channel", () => {
  assert.deepEqual(to(`https://kick.com/xqc/videos/${VOD}`), { kind: "vod", slug: "xqc", id: VOD, at: null });
  assert.deepEqual(to(`https://kick.com/xqc/videos/${VOD}?t=1h2m3s`), { kind: "vod", slug: "xqc", id: VOD, at: 3723 });
  assert.deepEqual(to(`https://kick.com/xqc/videos/${VOD}?t=95`), { kind: "vod", slug: "xqc", id: VOD, at: 95 });
  assert.deepEqual(to(`https://kick.com/xqc/videos/${VOD}?t=soon`), { kind: "vod", slug: "xqc", id: VOD, at: null });
  for (const text of [`https://kick.com/xqc/clips/${CLIP}`, `https://kick.com/xqc?clip=${CLIP}`, `https://kick.com/clips/${CLIP}`]) {
    assert.deepEqual(to(text), { kind: "clip", id: CLIP }, text);
  }
});

test("Kick's pages lead to ours", () => {
  assert.deepEqual(to("https://kick.com"), { name: "home" });
  assert.deepEqual(to("https://kick.com/browse/clips"), { name: "clips" });
  assert.deepEqual(to("https://kick.com/following"), { name: "following" });
  assert.deepEqual(to("https://kick.com/category/just-chatting"), { name: "category", slug: "just-chatting" });
  assert.deepEqual(to("https://kick.com/categories/games/minecraft"), { name: "category", slug: "minecraft" });
  assert.deepEqual(to("https://kick.com/category/irl/clips"), { name: "category", slug: "irl" });
  assert.deepEqual(to("https://kick.com/search?query=g%C3%BCne%C5%9F"), { name: "search", q: "güneş" });
});

test("everything else is left to the browser", () => {
  for (const text of ["xqc", "", "https://youtube.com/watch?v=1", "https://kick.com.evil.example/xqc", "https://evilkick.com/xqc", "https://kick.com@evil.example/xqc",
    "https://user:pass@kick.com/xqc", "https://kick.com:8443/xqc", "javascript:kick.com/xqc", "https://dashboard.kick.com/stream", "https://help.kick.com/en",
    "https://kick.com/transactions/subscriptions", "https://kick.com/settings", "https://kick.com/terms-of-service", `https://kick.com/video/${VOD}`,
    "https://kick.com/xqc/moderator", "https://kick.com/xqc/videos/a%2Fb", "https://kick.com/xqc/clips/nonsense", "https://kick.com/%2e%2e%2fx", "look at kick.com/xqc now"]) {
    assert.equal(to(text), null, text);
  }
});

test("links from Windows carry an address or just a channel", () => {
  const route = (text: string) => {
    const target = parseHandoff(text);
    return target?.kind === "page" ? target.route : target?.kind ?? null;
  };
  assert.deepEqual(route("kickflex:https://kick.com/xqc"), { name: "channel", slug: "xqc" });
  assert.deepEqual(route("kickflex://https://kick.com/xqc"), { name: "channel", slug: "xqc" });
  assert.deepEqual(route("KICKFLEX://xqc/"), { name: "channel", slug: "xqc" });
  assert.deepEqual(route("kickflex://kick.com/category/irl"), { name: "category", slug: "irl" });
  assert.deepEqual(route("https://kick.com/xqc"), { name: "channel", slug: "xqc" });
  assert.equal(route(`kickflex:https://kick.com/xqc/clips/${CLIP}`), "clip");
  assert.equal(route("kickflex:https://evil.example/xqc"), null);
  assert.equal(route("kickflex:javascript:alert(1)"), null);
});
