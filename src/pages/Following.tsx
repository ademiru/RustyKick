import { fmtInt, uptime } from "../lib/format";
import { t } from "../lib/i18n";
import { useAuthReady, useMe } from "../state/auth";
import { navigate } from "../state/router";
import { channelContext, TrackIndex, TrackList, TrackRow } from "../ui/cards";
import { Avatar, EmptyState, ErrorState, LiveDot, PageHeader, SignInState, useNow } from "../ui/common";
import { usePlayer } from "../state/player";
import { Page, RowSkeletons, useFollowed } from "./shared";

export function Following() {
  const me = useMe();
  const ready = useAuthReady();
  const followed = useFollowed();
  const now = useNow();
  const playing = usePlayer((s) => (s.source?.kind === "live" ? s.source.channel.slug : null));
  const list = followed.data ?? [];
  const liveCount = list.filter((f) => f.live).length;

  return (
    <Page>
      <PageHeader
        title={t("Following", "Takip edilenler")}
        meta={me && followed.data ? [
          `${fmtInt(list.length)} ${t(list.length === 1 ? "channel" : "channels", "kanal")}`,
          liveCount ? `${fmtInt(liveCount)} ${t("live", "canlı")}` : t("No one is live right now", "Şu an canlı yok"),
        ] : []}
      />
      {!ready ? null : !me ? (
        <SignInState
          title={t("Channels you follow", "Takip ettiğin kanallar")}
          body={t("Sign in with your Kick account to see the channels you follow, with live channels first.", "Kick hesabınla giriş yap; takip ettiğin kanallar canlı olanlar önce burada listelensin.")}
        />
      ) : followed.error && !followed.data ? (
        <ErrorState error={followed.error} onRetry={followed.reload} />
      ) : followed.data && list.length === 0 ? (
        <EmptyState
          icon="users"
          title={t("You don't follow anyone yet", "Henüz kimseyi takip etmiyorsun")}
          body={t("Click the heart on a channel page to follow it.", "Bir kanal sayfasında kalp düğmesiyle takip edebilirsin.")}
        />
      ) : (
        <TrackList
          cols="28px minmax(0,1.4fr) minmax(0,1fr) 84px 84px"
          optional={[2]}
          head={["#", t("Channel", "Kanal"), t("Category", "Kategori"), <span className="ta-r">{t("Viewers", "İzleyici")}</span>, <span className="ta-r">{t("Uptime", "Süre")}</span>]}
        >
          {followed.loading ? (
            <RowSkeletons n={8} cols={5} />
          ) : (
            list.map((f, i) => (
              <TrackRow
                key={f.slug}
                tall
                current={playing === f.slug}
                onClick={() => navigate({ name: "channel", slug: f.slug })}
                onContextMenu={channelContext(f)}
              >
                <TrackIndex n={i + 1} current={playing === f.slug} />
                <span className="track-main" role="cell">
                  <Avatar src={f.avatar} name={f.name} size={28} />
                  <span className="track-text">
                    <span className="track-title">{f.name}</span>
                    <span className="track-sub">{f.live ? f.live.title : t("Offline", "Çevrimdışı")}</span>
                  </span>
                </span>
                <span className="track-muted" role="cell">
                  {f.live ? (f.live.category?.name ?? t("No category", "Kategori yok")) : t("Offline", "Çevrimdışı")}
                </span>
                <span className="track-muted tnum ta-r" role="cell">
                  {f.live && (
                    <>
                      <LiveDot /> {fmtInt(f.live.viewers)}
                    </>
                  )}
                </span>
                <span className="track-muted tnum ta-r" role="cell">
                  {f.live ? uptime(f.live.startedAt, now) : ""}
                </span>
              </TrackRow>
            ))
          )}
        </TrackList>
      )}
    </Page>
  );
}
