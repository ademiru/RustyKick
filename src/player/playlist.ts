/**
 * Kick's live playlists (Amazon IVS) announce the segment being encoded right now, and the one
 * after it, in `#EXT-X-PREFETCH` tags. hls.js ignores those and stays three target durations
 * behind (about 18 s). Rewritten as ordinary entries, they load while they are being produced.
 */
export type LivePlaylist = {
  text: string;
  /** Seconds of announced, not yet finished segments at the end of the rewritten playlist. */
  ahead: number;
  /** Program time (ms, Kick's clock) at which the last finished segment ends. */
  finishedAt: number | null;
  /** Kick's clock minus this machine's clock, in ms. */
  clockOffset: number | null;
};

const num = (s: string) => Number.parseFloat(s);

export function rewriteLivePlaylist(text: string, now = Date.now()): LivePlaylist {
  const out: string[] = [];
  const durations: number[] = [];
  let clock: number | null = null;
  let offset: number | null = null;
  let ahead = 0;
  let targetAt = -1;
  // Segment lengths follow the streamer's keyframes; the recent average predicts the next ones.
  const predicted = () => {
    const recent = durations.slice(-4);
    return recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 2;
  };

  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    if (line.startsWith("#EXT-X-PREFETCH:")) {
      const d = predicted();
      ahead += d;
      out.push(`#EXTINF:${d.toFixed(3)},live`, line.slice(16));
      continue;
    }
    if (line === "#EXT-X-PREFETCH-DISCONTINUITY") {
      out.push("#EXT-X-DISCONTINUITY");
      continue;
    }
    if (line.startsWith("#EXT-X-TARGETDURATION:")) targetAt = out.length;
    else if (line.startsWith("#EXTINF:")) {
      const d = num(line.slice(8));
      if (Number.isFinite(d)) {
        durations.push(d);
        if (clock !== null) clock += d * 1000;
      }
    } else if (line.startsWith("#EXT-X-PROGRAM-DATE-TIME:")) {
      const at = Date.parse(line.slice(25));
      if (Number.isFinite(at)) clock = at;
    } else if (line.startsWith("#EXT-X-DATERANGE:")) {
      const server = /X-SERVER-TIME="([\d.]+)"/.exec(line);
      if (server) offset = num(server[1]) * 1000 - now;
    }
    out.push(line);
  }
  // Kick always declares 6 s; hls.js times its reloads and its distance to the edge by this.
  if (targetAt >= 0 && durations.length) {
    out[targetAt] = `#EXT-X-TARGETDURATION:${Math.max(1, Math.ceil(Math.max(...durations)))}`;
  }
  return { text: out.join("\n"), ahead, finishedAt: clock, clockOffset: offset };
}
