import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChatMessage } from "../src/api/types.ts";
import { chatLinkId, createChatLinks } from "../src/state/chatLinks.ts";

const message = (id: string, text: string, username = "Ada"): ChatMessage => ({
  id, at: "2026-12-22T10:02:03Z", user: { id: 1, username, slug: username.toLowerCase(), color: null },
  tokens: [{ text }], badges: [], replyTo: null,
});

function collect(text: string) {
  const feed = createChatLinks();
  feed.capture(message("one", text));
  feed.publish();
  return feed.links.get().entries;
}

test("mixed URLs preserve order, attribution, balanced punctuation, queries and fragments across emotes", () => {
  const feed = createChatLinks();
  const m = message("one", "bak (HTTP://Example.org/A_(B)). [www.example.com:8080/ok]!");
  m.tokens.push({ emote: { id: 1, name: "ignore.me", src: "https://cdn.example/1" } },
    { text: "örnek.com.tr/song?a=1&b=2#now,https://youtu.be/abc…" });
  m.replyTo = { id: "original", user: "Bob", text: "ignore.org" };
  feed.capture(m);
  feed.publish();
  const entries = feed.links.get().entries;
  assert.deepEqual(entries.map((e) => e.url), [
    "http://example.org/A_(B)", "https://www.example.com:8080/ok", "https://xn--rnek-4qa.com.tr/song?a=1&b=2#now", "https://youtu.be/abc",
  ]);
  assert.ok(entries.every((e) => e.username === "Ada" && e.at === m.at));
});

test("emails, credentials, unsafe schemes, malformed URLs and numbers are not links", () => {
  const entries = collect("a.b@music.apple.com foo+bar@x.io @foo.com javascript:bad.com ftp://evil.com mailto:a@b.com " +
    "data:text/plain,evil.com file:///evil.org https://youtube.com@evil.org/watch?v=x https://bad..org https:///bad.com " +
    "a.com:100000 www. 3.14 1.2.3.4 https://ok.org/path@name");
  assert.deepEqual(entries.map((e) => e.url), ["https://ok.org/path@name"]);
});

test("a full stop without a space is not a link, while real addresses without a scheme are", () => {
  const entries = collect("10.sınıfta 12.sinifta geldim.sonra evet.de tamam.ben 1.lig ok.Ama 3.5 " +
    "discord.gg/abc kick.com youtu.be/x t.me/kanal örnek.com.tr www.site.museum bit.ly/a");
  assert.deepEqual(entries.map((e) => e.url), ["https://discord.gg/abc", "https://kick.com/", "https://youtu.be/x", "https://t.me/kanal",
    "https://xn--rnek-4qa.com.tr/", "https://www.site.museum/", "https://bit.ly/a"]);
});

test("song requests match actual streaming hosts and media paths rather than lookalikes, profiles or query text", () => {
  const music = [
    "open.spotify.com/intl-tr/track/abc", "spotify.link/abc", "www.youtube.com/watch?v=s", "music.youtube.com/watch?v=abc",
    "m.youtube.com/shorts/abc", "youtu.be/abc", "soundcloud.com/art/song", "on.soundcloud.com/abc", "music.apple.com/tr/album/a?i=2",
    "artist.bandcamp.com/track/abc", "www.deezer.com/track/123", "tidal.com/browse/track/123",
  ];
  const other = [
    "open.spotify.com.evil.org/track/a", "notyoutube.com/watch?v=abc", "youtu.be.evil.org/song", "evil.com/?v=music.apple.com",
    "fakesoundcloud.com/art/song", "youtube.com/@channel", "open.spotify.com/artist/a", "soundcloud.com/profile",
  ];
  const entries = collect([...music, ...other].join(" "));
  assert.deepEqual(entries.filter((e) => e.song).map((e) => e.url), music.map((u) => `https://${u}`));
  assert.deepEqual(entries.filter((e) => !e.song).map((e) => e.url), other.map((u) => `https://${u}`));
});

test("written requests keep names and order without turning ordinary chat or URLs into extra requests", () => {
  const feed = createChatLinks();
  for (const [index, text] of [
    "!istek Tarkan – Kuzu Kuzu", "ŞARKI İSTEĞİ: Gülümse", "şarkı istek Duman", "istek şarkı: A & B",
    "!sr One", "!sr", "!istek   ", "Bu şarkı istek mi?", "!istekler kapalı", "!sr youtu.be/song", "example.org",
  ].entries()) {
    const m = message(String(index), text, `viewer${index}`);
    feed.capture(m);
    feed.capture(m);
  }
  feed.publish();
  const entries = feed.links.get().entries;
  assert.deepEqual(entries.filter(e => e.song).map(e => e.url ?? e.request), [
    "Tarkan – Kuzu Kuzu", "Gülümse", "Duman", "A & B", "One", "https://youtu.be/song",
  ]);
  assert.deepEqual(entries.filter(e => e.url).map(e => e.username), ["viewer9", "viewer10"]);
  feed.deleted("0");
  feed.banned("viewer1");
  feed.publish();
  assert.equal(feed.links.get().entries[0].username, "viewer2");
});

test("opening one occurrence leaves equal URLs untouched and late completion cannot mark a new room", () => {
  const feed = createChatLinks();
  const url = "https://youtu.be/x";
  const m = message("a", `!sr (${url}) ${url}`);
  feed.capture(m);
  feed.capture(message("b", url, "Bob"));
  feed.publish();
  const [first, second] = feed.links.get().entries;
  assert.equal(first.id, chatLinkId(m.id, 0, 5));
  assert.equal(second.id, chatLinkId(m.id, 0, 7 + url.length));
  feed.markOpened(second);
  feed.capture(m);
  feed.publish();
  assert.deepEqual(feed.links.get().entries.map(e => !!e.opened), [false, true, false]);
  feed.reset();
  feed.capture(m);
  feed.publish();
  feed.markOpened(first);
  assert.ok(feed.links.get().entries.every(e => !e.opened));
});

test("Kick song rewards capture bare titles, YouTube links and notes in arrival order", () => {
  const feed = createChatLinks();
  const at = Date.parse("2026-12-22T12:13:14Z");
  const reward = { kind: "reward" as const, user: "Ada", title: "İstek şarkı", text: "Duman – Senden Daha Güzel", amount: null, names: [] };
  const url = "https://youtu.be/1482T0yNkeo?si=eQgOhYio-hE_sRXG";
  const title = feed.captureActivity("act-1", reward, at);
  const parts = feed.captureActivity("act-2", { ...reward, user: "Can", text: `bunu aç ${url} lütfen` }, at + 1);
  feed.captureActivity("act-3", { ...reward, title: "Selam ver" }, at + 2);
  feed.captureActivity("act-4", { ...reward, title: "Selam ver", text: "example.org" }, at + 3);
  feed.publish();
  const entries = feed.links.get().entries;
  assert.deepEqual(entries.map(e => [e.username, e.song, e.url ?? e.request]), [
    ["Ada", true, reward.text], ["Can", true, url], ["Ada", false, "https://example.org/"],
  ]);
  assert.deepEqual(title, [entries[0]]);
  assert.deepEqual(parts, ["bunu aç", entries[1], "lütfen"]);
  assert.equal(entries[1].at, new Date(at + 1).toISOString());
  feed.markOpened(entries[1]);
  assert.deepEqual(feed.links.get().entries.map(e => !!e.opened), [false, true, false]);
});

test("text request bursts do not displace links", () => {
  const feed = createChatLinks();
  feed.capture(message("link", "example.org"));
  for (let i = 0; i <= 200; i++) feed.capture(message(String(i), `!sr Track ${i}`));
  feed.publish();
  const entries = feed.links.get().entries;
  assert.equal(entries[0].url, "https://example.org/");
  assert.deepEqual(entries.slice(1).map(e => e.url ?? e.request), Array.from({ length: 200 }, (_, i) => `Track ${i + 1}`));
});

test("history and live overlap deduplicates by message, not URL, including after dismissal or clearing", () => {
  const feed = createChatLinks();
  const history = message("one", "youtu.be/x youtu.be/x");
  const live = message("two", "youtu.be/x", "Bob");
  feed.capture(history);
  feed.publish();
  feed.capture(history);
  feed.capture(live);
  feed.publish();
  const entries = feed.links.get().entries;
  assert.deepEqual(entries.map((e) => e.username), ["Ada", "Ada", "Bob"]);
  feed.dismissLink(entries[0].id);
  feed.capture(history);
  feed.publish();
  assert.deepEqual(feed.links.get().entries, entries.slice(1));
  feed.clearLinks(true);
  feed.capture(live);
  feed.capture(message("three", "youtu.be/x", "Cara"));
  feed.publish();
  assert.deepEqual(feed.links.get().entries.map((e) => e.username), ["Cara"]);
});

test("deletions, bans and clears affect the right entries even inside a busy frame, without leaking to another room", () => {
  const a = createChatLinks(), b = createChatLinks();
  const m = message("one", "a.org b.org");
  a.capture(m);
  b.capture(m);
  a.capture(message("two", "b.org", "Bob"));
  a.publish();
  b.publish();
  a.deleted(m.id);
  a.capture(m);
  a.capture(message("extra", "c.org", "BOB"));
  a.banned("bob");
  a.deleted("late");
  a.capture(message("late", "d.org"));
  a.capture(message("new", "e.org"));
  a.publish();
  assert.deepEqual(a.links.get().entries.map((e) => e.url), ["https://e.org/"]);
  a.capture(message("before", "f.org"));
  a.chatCleared();
  a.capture(message("after", "g.org"));
  a.publish();
  assert.deepEqual(a.links.get().entries.map((e) => e.url), ["https://g.org/"]);
  a.reset();
  assert.deepEqual(a.links.get().entries, []);
  a.capture(m);
  a.publish();
  assert.deepEqual(a.links.get().entries, b.links.get().entries);
  assert.deepEqual(b.links.get().entries.map((e) => e.url), ["https://a.org/", "https://b.org/"]);
});

test("a burst retains the newest 200 links in order; replay of an evicted message does not displace them", () => {
  const feed = createChatLinks();
  for (let i = 0; i < 250; i++) feed.capture(message(String(i), `example.com/${i}`));
  feed.publish();
  feed.capture(message("0", "example.com/0"));
  feed.publish();
  assert.deepEqual(feed.links.get().entries.map((e) => e.url), Array.from({ length: 200 }, (_, i) => `https://example.com/${50 + i}`));
});

test("clearing one list leaves what only the other shows", () => {
  const fill = () => {
    const feed = createChatLinks();
    feed.capture(message("one", "https://example.org/a"));
    feed.capture(message("two", "!sr Tarkan"));
    feed.capture(message("three", "youtu.be/x"));
    feed.publish();
    return feed;
  };
  const left = (song: boolean) => {
    const feed = fill();
    feed.clearLinks(song);
    return feed.links.get().entries.map((e) => e.url ?? e.request);
  };
  assert.deepEqual(left(true), ["https://example.org/a"]);
  assert.deepEqual(left(false), ["Tarkan"]);
});
