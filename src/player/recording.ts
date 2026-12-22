import type { api } from "../api/commands";
import type { Vod } from "../api/types";

// Kick joins the live and archive feeds by start time (whole seconds), not by
// title or video UUID. A quick restart can already be first in the list.
function matchingVod(videos: Vod[], startSecond: number): Vod | undefined {
  let found: Vod | undefined;
  for (const vod of videos) {
    if (Math.floor(Date.parse(vod.startedAt) / 1000) !== startSecond) continue;
    if (found && found.id !== vod.id) return;
    found = vod;
  }
  return found;
}

const RETRY_MS = [5_000, 10_000, 15_000, 30_000, 60_000, 60_000, 60_000, 60_000];

/** One sequential lookup per ended stream, including when several surfaces are mounted. */
export function watchRecording(
  channel: { id: number; slug: string },
  startedAt: string,
  kick: Pick<typeof api, "channelVideos" | "vodSource">,
  ready: (vod: Vod, videos: Vod[]) => void,
) {
  const startSecond = Math.floor(Date.parse(startedAt) / 1000);
  let cancelled = false;
  let timer: number | undefined;
  let retries = 0;

  async function check() {
    const videos = await kick.channelVideos(channel.slug).catch(() => null);
    if (cancelled) return;
    const vod = videos && matchingVod(videos, startSecond);
    if (videos && vod) {
      // The list can appear before recording_url exists. Let playVod fetch a
      // fresh URL at click time rather than retaining a potentially signed URL.
      const source = await kick.vodSource(channel.id, vod.id).catch(() => null);
      if (cancelled) return;
      if (source?.id === vod.id && source.playbackUrl) {
        ready(vod, videos);
        return;
      }
    }
    if (retries < RETRY_MS.length) timer = setTimeout(check, RETRY_MS[retries++]);
  }

  if (Number.isFinite(startSecond)) void check();
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}
