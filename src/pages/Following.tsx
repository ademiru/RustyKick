import { useState } from "react";
import type { FollowedChannel } from "../api/types";
import { SearchInput } from "../browse/FilterBar";
import { fmtInt, uptime } from "../lib/format";
import { prefs, usePref } from "../state/prefs";
import { Segmented } from "../ui/form";
import { t } from "../lib/i18n";
import { useAuthReady, useMe } from "../state/auth";
import { usePlayer } from "../state/player";
import { navigate } from "../state/router";
import { channelContext, LiveTile, watchLive, type LiveTileData } from "../ui/cards";
import { Avatar, EmptyState, ErrorState, PageHeader, Section, SignInState, useNow } from "../ui/common";
import { Icon } from "../ui/Icon";
import { KeptNotice, Page, TileSkeletons, useFollowed } from "./shared";

/** One followed channel on air per line, for people who pick by name rather than picture. */
function LiveRow({ card, now, current }: { card: LiveTileData; now: number; current: boolean }) {
  return (
    <button type="button" className="live-row" data-current={current ? "" : undefined} onClick={() => watchLive(card.slug)} onContextMenu={channelContext(card)}>
      <Avatar src={card.avatar} name={card.name} size={36} />
      <span className="live-row-name">
        <strong>{card.name}</strong>
        <span>{card.category?.name ?? t("No category", "Kategori yok")}</span>
      </span>
      <span className="live-row-title" data-tip={card.title || undefined}>{card.title}</span>
      <span className="live-row-viewers tnum">{fmtInt(card.viewers)} {t(card.viewers === 1 ? "viewer" : "viewers", "izleyici")}</span>
      <span className="live-row-time tnum" data-tip={t("Time live", "Yayın süresi")}>{uptime(card.startedAt, now)}</span>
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
  const view = usePref("followView");
  const [find, setFind] = useState("");
  const list = followed.data ?? [];
  const liveCount = list.filter((f) => f.live).length;
  const query = find.trim().toLowerCase();
  const shown = query ? list.filter((f) => `${f.name} ${f.slug}`.toLowerCase().includes(query)) : list;
  const live = shown.flatMap(({ live, ...channel }) => (live ? [{ ...channel, ...live }] : []));
  const offline = shown.filter((f) => !f.live);

  return (
    <Page>
      <PageHeader
        title={t("Following", "Takip edilenler")}
        meta={me && followed.data ? [
          `${fmtInt(list.length)} ${t(list.length === 1 ? "channel" : "channels", "kanal")}`,
          followed.error && !liveCount ? "" : liveCount ? `${fmtInt(liveCount)} ${t("live", "canlı")}` : t("No one is live right now", "Şu an canlı yok"),
        ].filter(Boolean) : []}
        actions={<>
          {list.length > 12 && <SearchInput value={find} placeholder={t("Find a channel", "Kanal bul")} onChange={setFind} />}
          {liveCount > 0 && (
            <Segmented label={t("Layout", "Görünüm")} value={view} onChange={(followView) => prefs.set({ followView })}
              options={[["grid", t("Grid", "Izgara")], ["list", t("List", "Liste")]]} />
          )}
        </>}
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
        <div className="grid grid-video"><TileSkeletons n={12} /></div>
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
              {view === "grid" ? (
                <div className="grid grid-video">
                  {live.map((card) => <LiveTile key={card.slug} card={card} now={now} current={playing === card.slug} />)}
                </div>
              ) : (
                <div className="live-rows">
                  {live.map((card) => <LiveRow key={card.slug} card={card} now={now} current={playing === card.slug} />)}
                </div>
              )}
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
