import { fmtInt, uptime } from "../lib/format";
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
        title="Takip edilenler"
        meta={me && followed.data ? [`${list.length} kanal`, liveCount ? `${liveCount} canlı` : "Şu an canlı yok"] : []}
      />
      {!ready ? null : !me ? (
        <SignInState title="Takip ettiğin kanallar" body="Kick hesabınla giriş yap; takip ettiğin kanallar canlı olanlar önce burada listelensin." />
      ) : followed.error && !followed.data ? (
        <ErrorState error={followed.error} onRetry={followed.reload} />
      ) : followed.data && list.length === 0 ? (
        <EmptyState icon="users" title="Henüz kimseyi takip etmiyorsun" body="Bir kanal sayfasında kalp düğmesiyle takip edebilirsin." />
      ) : (
        <TrackList
          cols="28px minmax(0,1.4fr) minmax(0,1fr) 84px 84px"
          optional={[2]}
          head={["#", "Kanal", "Kategori", <span className="ta-r">İzleyici</span>, <span className="ta-r">Süre</span>]}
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
                    <span className="track-sub">{f.live ? f.live.title : "Çevrimdışı"}</span>
                  </span>
                </span>
                <span className="track-muted" role="cell">
                  {f.live ? (f.live.category?.name ?? "Kategori yok") : "Çevrimdışı"}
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
