import { fmtAgo, fmtClock } from "../lib/format";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { clearRecent, library, type RecentItem } from "../state/library";
import { useLiveInfo } from "../state/live";
import { playClip, playVod, usePlayer, withChannel } from "../state/player";
import { navigate } from "../state/router";
import { channelContext, TrackIndex, TrackList, TrackRow, TrackThumb } from "../ui/cards";
import { Avatar, Button, EmptyState, LiveDot, PageHeader, useNow } from "../ui/common";
import { Page } from "./shared";

function open(r: RecentItem) {
  if (r.type === "channel") {
    navigate({ name: "channel", slug: r.slug });
    return;
  }
  void withChannel(r.channel.slug, (ch) => {
    if (r.type === "vod")
      void playVod(ch, {
        id: r.id,
        title: r.title,
        startedAt: r.startedAt,
        durationMs: r.durationMs,
        views: 0,
        category: null,
        thumbnail: r.thumbnail,
      });
    else
      void playClip(ch, {
        id: r.id,
        title: r.title,
        durationS: r.durationS,
        views: 0,
        createdAt: new Date(r.at).toISOString(),
        creator: "",
        category: null,
        thumbnail: r.thumbnail,
        channelSlug: ch.slug,
      });
    navigate({ name: "channel", slug: ch.slug });
  });
}

function ChannelLive({ slug }: { slug: string }) {
  const info = useLiveInfo(slug);
  return info?.live ? (
    <>
      <LiveDot /> {t("Live", "Canlı")}
    </>
  ) : (
    <>{t("Channel", "Kanal")}</>
  );
}

export function Recent() {
  const recent = useStore(library, (s) => s.recent);
  const progress = useStore(library, (s) => s.progress);
  const currentId = usePlayer((s) =>
    s.source ? (s.source.kind === "live" ? `c:${s.source.channel.slug}` : s.source.kind === "vod" ? s.source.vod.id : s.source.clip.id) : null,
  );
  const now = useNow();

  return (
    <Page>
      <PageHeader
        title={t("Recently watched", "Son izlenenler")}
        meta={recent.length ? [
          `${recent.length} ${t(recent.length === 1 ? "item" : "items", "öğe")}`,
          t("Stored on this device", "Bu cihazda saklanır"),
        ] : []}
        actions={
          recent.length > 0 && (
            <Button variant="secondary" onClick={clearRecent}>
              {t("Clear history", "Geçmişi temizle")}
            </Button>
          )
        }
      />
      {recent.length === 0 ? (
        <EmptyState
          icon="history"
          title={t("You haven't watched anything yet", "Henüz bir şey izlemedin")}
          body={t("Channels, broadcasts and clips you watch will appear here.", "İzlediğin kanallar, yayınlar ve klipler burada listelenir.")}
        />
      ) : (
        <TrackList
          cols="28px minmax(0,1fr) 110px 110px 96px"
          optional={[2]}
          head={["#", t("Title", "Başlık"), t("Type", "Tür"), t("Watched", "İzlendi"), <span className="ta-r">{t("Duration", "Süre")}</span>]}
        >
          {recent.map((r, i) => {
            const key = r.type === "channel" ? `c:${r.slug}` : r.id;
            const current = currentId === key;
            const p = r.type === "vod" ? progress[r.id] : undefined;
            return (
              <TrackRow
                key={`${r.type}:${key}`}
                tall
                current={current}
                onClick={() => open(r)}
                onContextMenu={channelContext(r.type === "channel" ? r : r.channel)}
              >
                <TrackIndex n={i + 1} current={current} />
                <span className="track-main" role="cell">
                  {r.type === "channel" ? (
                    <Avatar src={r.avatar} name={r.name} size={28} />
                  ) : (
                    <TrackThumb src={r.thumbnail} />
                  )}
                  <span className="track-text">
                    <span className="track-title">{r.type === "channel" ? r.name : r.title || t("Untitled", "Adsız")}</span>
                    <span className="track-sub">{r.type === "channel" ? `kick.com/${r.slug}` : r.channel.name}</span>
                  </span>
                </span>
                <span className="track-muted" role="cell">
                  {r.type === "channel" ? <ChannelLive slug={r.slug} /> : r.type === "vod" ? t("Past broadcast", "Geçmiş yayın") : t("Clip", "Klip")}
                </span>
                <span className="track-muted tnum" role="cell">
                  {fmtAgo(r.at, now)}
                </span>
                <span className="track-muted tnum ta-r" role="cell">
                  {r.type === "vod"
                    ? p && p.t < p.d - 30
                      ? `${fmtClock(p.t)} / ${fmtClock(r.durationMs / 1000)}`
                      : fmtClock(r.durationMs / 1000)
                    : r.type === "clip"
                      ? fmtClock(r.durationS)
                      : ""}
                </span>
              </TrackRow>
            );
          })}
        </TrackList>
      )}
    </Page>
  );
}
