// node --test tests/
import assert from "node:assert/strict";
import { test } from "node:test";
import { rewriteLivePlaylist } from "../src/player/playlist.ts";

const PLAYLIST = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:6
#EXT-X-MEDIA-SEQUENCE:586
#EXT-X-DATERANGE:ID="playlist-creation-1",CLASS="timestamp",START-DATE="2026-12-18T17:52:23.353Z",END-ON-NEXT=YES,X-SERVER-TIME="1797616343.35"
#EXT-X-PROGRAM-DATE-TIME:2026-12-18T17:52:14.903Z
#EXTINF:4.167,live
https://x.live-video.net/a.ts
#EXT-X-PROGRAM-DATE-TIME:2026-12-18T17:52:19.070Z
#EXTINF:4.167,live
https://x.live-video.net/b.ts
#EXT-X-PREFETCH:https://x.live-video.net/c.ts
#EXT-X-PREFETCH:https://x.live-video.net/d.ts
`;

test("announced segments become ordinary entries", () => {
  const p = rewriteLivePlaylist(PLAYLIST, 1797616343000);
  assert.ok(!p.text.includes("PREFETCH"));
  assert.match(p.text, /#EXTINF:4\.167,live\nhttps:\/\/x\.live-video\.net\/c\.ts\n#EXTINF:4\.167,live\nhttps:\/\/x\.live-video\.net\/d\.ts/);
  assert.equal(p.ahead.toFixed(3), "8.334");
  assert.match(p.text, /#EXT-X-TARGETDURATION:5\n/);
});

test("reads Kick's clock and where finished video ends", () => {
  const p = rewriteLivePlaylist(PLAYLIST, 1797616343000);
  assert.equal(Math.round(p.clockOffset!), 350);
  assert.equal(new Date(p.finishedAt!).toISOString(), "2026-12-18T17:52:23.237Z");
});

test("a finished or plain playlist keeps its segments", () => {
  const p = rewriteLivePlaylist("#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2.000,\na.ts\n#EXT-X-ENDLIST\n", 0);
  assert.equal(p.ahead, 0);
  assert.equal(p.clockOffset, null);
  assert.ok(p.text.includes("a.ts") && p.text.includes("#EXT-X-ENDLIST"));
});
