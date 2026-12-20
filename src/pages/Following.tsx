import { useState } from "react";
import type { FollowedChannel, FollowedLive } from "../api/types";
import { SearchInput } from "../browse/FilterBar";
import { fmtInt, uptime } from "../lib/format";
import { t } from "../lib/i18n";
import { useAuthReady, useMe } from "../state/auth";
import { usePlayer } from "../state/player";
import { navigate } from "../state/router";
import { channelContext, watchLive } from "../ui/cards";
import { Avatar, EmptyState, ErrorState, Img, PageHeader, Section, SignInState, Skel, useNow } from "../ui/common";
import { Icon } from "../ui/Icon";
import { KeptNotice, Page, useFollowed } from "./shared";

/** A followed channel on air: picture on the left, everything worth knowing on the right. */
function OnAirCard({ f, live, now, playing }: { f: FollowedChannel; live: FollowedLive; now: number; playing: boolean }) {
  return (
    <button type="button" className="air" data-current={playing ? "" : undefined} onClick={() => watchLive(f.slug)} onContextMenu={channelContext(f)}>
      <span className="air-thumb">
        <Img src={live.thumbnail} fallback={<span className="thumb-empty"><Icon name="tv" size={20} /></span>} />
        <span className="air-time tnum">{uptime(live.startedAt, now)}</span>
      </span>
      <span className="air-body">
        <span className="air-who">
          <Avatar src={f.avatar} name={f.name} size={42} onAir />
          <span className="air-name">
            <strong>{f.name}</strong>
            <span>{live.category?.name ?? t("No category", "Kategori yok")}</span>
          </span>
        </span>
        <span className="air-title">{live.title}</span>
        <span className="air-foot">
          <span className="air-viewers tnum">
            <Icon name="users" size={14} />
            {fmtInt(live.viewers)} {t(live.viewers === 1 ? "viewer" : "viewers", "izleyici")}
          </span>
          <span className="search-go">
            <Icon name={playing ? "volume" : "play"} size={13} />
            {playing ? t("Watching", "İzliyorsun") : t("Watch", "İzle")}
          </span>
        </span>
      </span>
    </button>
  );
}

const OfflineCard = ({ f }: { f: FollowedChannel }) => (
  <button type="button" className="search-hit" onClick={() => navigate({ name: "channel", slug: f.slug })} onContextMenu={channelContext(f)}>
    <Avatar src={f.avatar} name={f.name} size={40} />
    <span className="search-hit-text">
      <span className="search-hit-name"><span>{f.name}</span></span>
    </span>
    <span className="search-go"><Icon name="forward" size={14} /></span>
  </button>
);

export function Following() {
  const me = useMe();
  const ready = useAuthReady();
  const followed = useFollowed();
  const now = useNow();
  const playing = usePlayer((s) => (s.source?.kind === "live" ? s.source.channel.slug : null));
  const [find, setFind] = useState("");
  const list = followed.data ?? [];
  const liveCount = list.filter((f) => f.live).length;
  const query = find.trim().toLowerCase();
  const shown = query ? list.filter((f) => `${f.name} ${f.slug}`.toLowerCase().includes(query)) : list;
  const live = shown.filter((f) => f.live);
  const offline = shown.filter((f) => !f.live);

  return (
    <Page>
      <PageHeader
        title={t("Following", "Takip edilenler")}
        meta={me && followed.data ? [
          `${fmtInt(list.length)} ${t(list.length === 1 ? "channel" : "channels", "kanal")}`,
          followed.error && !liveCount ? "" : liveCount ? `${fmtInt(liveCount)} ${t("live", "canlı")}` : t("No one is live right now", "Şu an canlı yok"),
        ].filter(Boolean) : []}
        actions={list.length > 12 && <SearchInput value={find} placeholder={t("Find a channel", "Kanal bul")} onChange={setFind} />}
      />
      {me && <KeptNotice query={followed} />}
      {!ready ? null : !me ? (
        <SignInState
          title={t("Channels you follow", "Takip ettiğin kanallar")}
          body={t("Sign in with your Kick account to see the channels you follow, with live channels first.", "Kick hesabınla giriş yap; takip ettiğin kanallar canlı olanlar önce burada listelensin.")}
        />
      ) : followed.error && !followed.data ? (
        <ErrorState error={followed.error} onRetry={followed.reload} />
      ) : followed.loading ? (
        <div className="off-grid">{Array.from({ length: 24 }, (_, i) => <Skel key={i} w="100%" h={62} r={12} />)}</div>
      ) : list.length === 0 ? (
        <EmptyState
          icon="users"
          title={t("You don't follow anyone yet", "Henüz kimseyi takip etmiyorsun")}
          body={t("Click the heart on a channel page to follow it.", "Bir kanal sayfasında kalp düğmesiyle takip edebilirsin.")}
        />
      ) : shown.length === 0 ? (
        <EmptyState
          icon="search"
          title={t(`No channel matches "${find.trim()}"`, `"${find.trim()}" ile eşleşen kanal yok`)}
          body={t("This only looks through the channels you follow.", "Yalnızca takip ettiğin kanallarda aranır.")}
        />
      ) : (
        <>
          {live.length > 0 && (
            <Section title={t("Live now", "Şu an canlı")}>
              <div className="air-grid">
                {live.map((f) => <OnAirCard key={f.slug} f={f} live={f.live!} now={now} playing={playing === f.slug} />)}
              </div>
            </Section>
          )}
          {offline.length > 0 && (
            <Section title={t("Offline", "Çevrimdışı")}>
              <div className="off-grid">
                {offline.map((f) => <OfflineCard key={f.slug} f={f} />)}
              </div>
            </Section>
          )}
        </>
      )}
    </Page>
  );
}
