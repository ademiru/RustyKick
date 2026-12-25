import { useState } from "react";
import { api } from "../api/commands";
import type { Clip, ClipTime } from "../api/types";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { useAuthReady, useMe } from "../state/auth";
import { library } from "../state/library";
import { playClip, usePlayer, withChannel } from "../state/player";
import { navigate } from "../state/router";
import { ClipTile } from "../ui/cards";
import { EmptyState, ErrorState, PageHeader, SignInLine } from "../ui/common";
import { Page, TileSkeletons, useFollowed } from "./shared";

const TIMES: { value: ClipTime; label: string }[] = [
  { value: "day", label: t("Today", "Bugün") },
  { value: "week", label: t("This week", "Bu hafta") },
  { value: "month", label: t("This month", "Bu ay") },
  { value: "all", label: t("All time", "Tümü") },
];

const MAX_CHANNELS = 10;

export function playClipOf(clip: Clip) {
  void withChannel(clip.channelSlug, (ch) => {
    void playClip(ch, clip);
    navigate({ name: "channel", slug: ch.slug });
  });
}

export function Clips() {
  const me = useMe();
  const ready = useAuthReady();
  const followed = useFollowed();
  const recent = useStore(library, (s) => s.recent);
  const [time, setTime] = useState<ClipTime>("week");
  const current = usePlayer((s) => (s.source?.kind === "clip" ? s.source.clip.id : null));

  // Signed in: followed channels (live ones first, as followed_list orders them).
  // Signed out: channels watched on this device.
  const channels = me
    ? (followed.data ?? []).map((f) => ({ slug: f.slug, name: f.name }))
    : [
        ...new Map(
          recent.map((r) => (r.type === "channel" ? [r.slug, { slug: r.slug, name: r.name }] : [r.channel.slug, r.channel])),
        ).values(),
      ];
  const picked = channels.slice(0, MAX_CHANNELS);
  const names = new Map(picked.map((c) => [c.slug, c.name]));
  const key = picked.length ? `clips:${time}:${picked.map((c) => c.slug).join(",")}` : null;

  const clips = useQuery<Clip[]>(
    key,
    async () => {
      const settled = await Promise.allSettled(picked.map((c) => api.channelClips(c.slug, "view", time)));
      const ok = settled.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
      if (ok.length === 0) {
        const failed = settled.find((r): r is PromiseRejectedResult => r.status === "rejected");
        if (failed) throw failed.reason;
      }
      return ok.sort((a, b) => b.views - a.views).slice(0, 48);
    },
    5 * 60_000,
  );

  const waiting = !ready || (me && followed.loading);

  return (
    <Page>
      <PageHeader
        title={t("Clips", "Klipler")}
        meta={[me
          ? t(`From ${MAX_CHANNELS} channels you follow, live ones first`, `Takip ettiğin ${MAX_CHANNELS} kanaldan, önce canlı olanlar`)
          : picked.length ? t("From channels you recently watched", "Son izlediğin kanallardan") : null]}
        actions={
          <div className="segmented" role="tablist">
            {TIMES.map((t) => (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={time === t.value}
                data-active={time === t.value ? "" : undefined}
                onClick={() => setTime(t.value)}
              >
                {t.label}
              </button>
            ))}
          </div>
        }
      />
      {ready && !me && <SignInLine text={t("Sign in to see clips from channels you follow.", "Takip ettiğin kanalların kliplerini görmek için giriş yap.")} />}
      {waiting ? (
        <div className="grid grid-video">
          <TileSkeletons n={8} />
        </div>
      ) : me && followed.error && !followed.data ? (
        <ErrorState error={followed.error} onRetry={followed.reload} />
      ) : picked.length === 0 ? (
        <EmptyState
          icon="clip"
          title={me ? t("You don't follow any channels yet", "Takip ettiğin kanal yok") : t("You haven't watched any channels yet", "Henüz kanal izlemedin")}
          body={me
            ? t("Follow channels to see their popular clips here.", "Kanalları takip ettikçe popüler klipleri burada görürsün.")
            : t("Popular clips from channels you watch will appear here.", "İzlediğin kanalların popüler klipleri burada görünür.")}
        />
      ) : clips.error && !clips.data ? (
        <ErrorState error={clips.error} onRetry={clips.reload} />
      ) : clips.data && clips.data.length === 0 ? (
        <EmptyState icon="clip" title={t("No clips in this time range", "Bu aralıkta klip yok")} body={t("Try a wider time range.", "Daha geniş bir zaman aralığı dene.")} />
      ) : (
        <div className="grid grid-video" data-stale={clips.loading && clips.data ? "" : undefined}>
          {clips.data ? (
            clips.data.map((c) => (
              <ClipTile
                key={c.id}
                clip={c}
                current={current === c.id}
                showChannel={names.get(c.channelSlug) ?? c.channelSlug}
                onPlay={() => playClipOf(c)}
              />
            ))
          ) : (
            <TileSkeletons n={8} />
          )}
        </div>
      )}
    </Page>
  );
}
