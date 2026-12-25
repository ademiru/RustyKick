import { useEffect, useRef, useState } from "react";
import { api } from "../api/commands";
import { on } from "../api/events";
import type { Channel as Ch, Clip, LiveCard, Page as P, Vod } from "../api/types";
import { fmtAgo, fmtClock, fmtCompact, fmtDate, fmtInt, LANGUAGES } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery, type Query } from "../lib/query";
import { useStore } from "../lib/store";
import { channelMenu, kickUrl, openExternal } from "../state/actions";
import { useStanding } from "../chat/role";
import { toggleFollow } from "../state/follow";
import { addToMulti, openMulti, useMulti } from "../multi/state";
import { library, refreshRef, toggleBell, useVisible } from "../state/library";
import { noteChannel } from "../state/live";
import { notificationsQuiet } from "../state/notifications";
import { playClip, playFromStart, playLive, playVod, player, setPodcast, sourceTitle, usePlayer, type Source } from "../state/player";
import { usePref } from "../state/prefs";
import { navigate, scrollToTop } from "../state/router";
import { enterStreamer } from "../state/view";
import { toast } from "../state/toasts";
import { KickProgress, RewardsShelf } from "../shell/KickProgress";
import { useMe } from "../state/auth";
import { VideoSurface } from "../shell/VideoSurface";
import { ClipTile, LiveTile, VodTile } from "../ui/cards";
import { Avatar, Button, Carousel, ErrorState, IconButton, Img, Section, Skel, Verified, useNow } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { ChannelAbout } from "./ChannelAbout";
import { Page, TileSkeletons, useFollowing } from "./shared";

function useChannel(slug: string) {
  return useQuery<Ch>(
    `channel:${slug}`,
    () =>
      api.channelGet(slug).then((c) => {
        noteChannel(c);
        refreshRef(c);
        return c;
      }),
    60_000,
  );
}

type WatchProps = { ch: Ch; source: Source | null; latest: Vod | null };

function Stage({ ch, source, latest }: WatchProps) {
  const podcast = usePref("podcast");
  if (source && podcast)
    return (
      <div className="watch-podcast">
        <Icon name="podcast" size={18} />
        <span>{t("Listening in podcast mode", "Podcast modunda dinliyorsun")}</span>
        <Button icon="film" onClick={() => setPodcast(false)}>{t("Show the picture", "Görüntüyü aç")}</Button>
      </div>
    );
  if (source) return <div className="watch-frame"><VideoSurface slot="stage" className="watch-stage" /></div>;

  if (ch.live)
    return (
      <button type="button" className="watch-stage watch-idle" onClick={() => playLive(ch)}>
        <Img src={ch.live.thumbnail} />
        <span className="watch-cta">
          <Icon name="play" size={16} />
          {t("Watch live", "Yayını izle")}
        </span>
      </button>
    );

  return (
    <div className="watch-stage watch-offline">
      <Img src={ch.banner ?? latest?.thumbnail ?? null} />
      <div className="watch-offline-copy">
        <strong>{t(`${ch.name} is offline`, `${ch.name} şu an çevrimdışı`)}</strong>
        {latest && (
          <Button variant="primary" icon="play" onClick={() => void playVod(ch, latest)}>
            {t("Watch latest broadcast", "Son yayını izle")}
          </Button>
        )}
      </div>
    </div>
  );
}

function Videos({ ch, videos }: { ch: Ch; videos: Query<Vod[]> }) {
  const [all, setAll] = useState(false);
  const current = usePlayer((s) => (s.source?.kind === "vod" ? s.source.vod.id : null));
  const progress = useStore(library, (s) => s.progress);
  if (videos.data && videos.data.length === 0) return null;
  const list = videos.data ?? [];
  const shown = all ? list : list.slice(0, 8);
  return (
    <Section
      title={t("Past broadcasts", "Geçmiş yayınlar")}
      right={
        list.length > 8 && (
          <Button variant="quiet" onClick={() => setAll(!all)}>
            {all ? t("Show less", "Daha az göster") : t(`Show all (${list.length})`, `Tümünü göster (${list.length})`)}
          </Button>
        )
      }
    >
      {videos.error && !videos.data ? (
        <ErrorState error={videos.error} onRetry={videos.reload} compact />
      ) : (
        <div className="grid grid-video">
          {videos.loading ? <TileSkeletons n={4} /> : shown.map((v) => {
            const p = progress[v.id];
            return (
              <VodTile
                key={v.id}
                vod={v}
                current={current === v.id}
                progress={p && p.t > 10 && p.t < p.d - 30 ? p.t / p.d : null}
                onPlay={() => {
                  void playVod(ch, v);
                  scrollToTop();
                }}
              />
            );
          })}
        </div>
      )}
    </Section>
  );
}

function Clips({ ch }: { ch: Ch }) {
  const clips = useQuery<Clip[]>(
    `chclips:${ch.slug}`,
    async () => {
      const month = await api.channelClips(ch.slug, "view", "month");
      return month.length ? month : api.channelClips(ch.slug, "view", "all");
    },
    5 * 60_000,
  );
  const current = usePlayer((s) => (s.source?.kind === "clip" ? s.source.clip.id : null));
  if (clips.data && clips.data.length === 0) return null;
  if (clips.error && !clips.data)
    return (
      <Section title={t("Clips", "Klipler")}>
        <ErrorState error={clips.error} onRetry={clips.reload} compact />
      </Section>
    );
  return (
    <Carousel title={t("Clips", "Klipler")} className="carousel-video">
      {clips.data ? (
        clips.data.slice(0, 20).map((c) => (
          <ClipTile
            key={c.id}
            clip={c}
            current={current === c.id}
            onPlay={() => {
              void playClip(ch, c);
              scrollToTop();
            }}
          />
        ))
      ) : (
        <TileSkeletons n={5} />
      )}
    </Carousel>
  );
}

function Similar({ ch, categorySlug }: { ch: Ch; categorySlug: string | null }) {
  const visible = useVisible();
  const now = useNow();
  const similar = useQuery<P<LiveCard>>(
    categorySlug ? `livestreams:${categorySlug}:` : null,
    () => api.livestreams({ category: categorySlug! }),
    60_000,
  );
  const list = (similar.data?.items ?? []).filter((c) => c.slug !== ch.slug && visible.channel({ slug: c.slug })).slice(0, 16);
  if (!categorySlug || (similar.data && list.length === 0) || (similar.error && !similar.data)) return null;
  return (
    <Carousel title={t("Similar channels", "Benzer kanallar")} className="carousel-video">
      {similar.data
        ? list.map((c) => <LiveTile key={c.slug} card={c} now={now} showCategory={false} />)
        : <TileSkeletons n={4} />}
    </Carousel>
  );
}

function BroadcastClock({ start }: { start: string }) {
  const now = useNow(1000);
  return <span className="watch-clock" data-tip={t("Stream uptime", "Yayın süresi")}>
    <Icon name="clock" size={14} />{fmtClock((now - Date.parse(start)) / 1000)}
  </span>;
}

function Audience({ live, refresh }: { live: NonNullable<Ch["live"]>; refresh: () => void }) {
  const [samples, setSamples] = useState<number[]>([]);
  useEffect(() => {
    let last = Date.now();
    const update = () => {
      if (!document.hidden && Date.now() - last >= 59_000) {
        last = Date.now();
        refresh();
      }
    };
    const timer = window.setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [refresh]);

  // Sample once per minute, not on unrelated changes such as following a channel.
  const bucket = useRef<number | null>(null);
  useEffect(() => {
    const minute = Math.floor(Date.now() / 60_000);
    const replace = bucket.current === minute;
    bucket.current = minute;
    setSamples(prev => [...(replace ? prev.slice(0, -1) : prev.slice(-14)), live.viewers]);
  }, [live]);

  const low = Math.min(...samples);
  const range = Math.max(...samples) - low;
  const delta = live.viewers - samples[0];
  return (
    <div className="watch-data tnum">
      {samples.length >= 3 && (
        <span
          className="watch-trend"
          data-tip={`${t(`Last ${samples.length} samples`, `Son ${samples.length} ölçüm`)} · ${delta > 0 ? "+" : ""}${fmtInt(delta)} ${t(Math.abs(delta) === 1 ? "viewer" : "viewers", "izleyici")}`}
        >
          <svg viewBox="0 0 78 26" aria-hidden="true">
            <polyline fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round"
              points={samples.map((n, i) => `${2 + i * 74 / (samples.length - 1)},${range ? 23 - (n - low) * 20 / range : 13}`).join(" ")} />
          </svg>
        </span>
      )}
      <span className="watch-audience" data-tip={t("Watching now", "Şu anda izleyenler")}>
        <Icon name="users" size={18} />
        <strong>{fmtInt(live.viewers)}</strong>
        <span>{t(live.viewers === 1 ? "viewer" : "viewers", "izleyici")}</span>
      </span>
      <BroadcastClock start={live.startedAt} />
    </div>
  );
}

function HeaderActions({ ch, source, latest }: WatchProps) {
  const bell = useStore(library, (s) => s.bells.some((b) => b.slug === ch.slug));
  const together = useMulti((s) => s.list.some((c) => c.slug === ch.slug));
  const following = useFollowing(ch);
  const { data: standing } = useStanding(ch);
  const followLabel = following ? t("Following", "Takip ediliyor") : t("Follow", "Takip et");
  return (
    <div className="watch-actions">
      {ch.live && source && source.kind !== "live" && (
        <Button className="watch-switch" aria-label={t("Watch live", "Canlı izle")} onClick={() => playLive(ch)}>
          <span className="live-dot" /> <span>{t("Watch live", "Canlı izle")}</span>
        </Button>
      )}
      {ch.live && source?.kind === "live" && (
        <Button className="watch-switch" icon="history" aria-label={t("From the start", "Baştan izle")} data-tip={t("Watch this broadcast from its beginning", "Bu yayını başlangıcından itibaren izle")}
          onClick={() => void playFromStart(ch)}>
          <span>{t("From the start", "Baştan izle")}</span>
        </Button>
      )}
      {!ch.live && source?.kind === "clip" && latest && (
        <Button className="watch-switch" icon="play" aria-label={t("Latest broadcast", "Son yayın")} onClick={() => void playVod(ch, latest)}>
          <span>{t("Latest broadcast", "Son yayın")}</span>
        </Button>
      )}
      <Button
        icon={following ? "heartFill" : "heart"}
        variant={following ? "secondary" : "primary"}
        aria-pressed={following}
        aria-label={followLabel}
        data-tip={following ? t("Unfollow", "Takibi bırak") : undefined}
        onClick={() => void toggleFollow(ch.slug, ch.name, following)}
      >
        <span>{followLabel}</span>
      </Button>
      {(ch.affiliate || ch.subscriberBadges.length > 0 || standing?.subscription) && !standing?.broadcaster && (
        <Button icon="star" variant="secondary" className="watch-subscribe"
          data-tip={t("Open channel on Kick", "Kanalı Kick’te aç")}
          onClick={() => openExternal(kickUrl(encodeURIComponent(ch.slug)))}>
          {standing?.subscription ? t("Subscribed", "Abonesin") : t("Subscribe", "Abone ol")}
          <Icon name="external" size={14} />
        </Button>
      )}
      {(!source || source.kind === "live") && (
        <Button
          className="watch-streamer"
          icon="chat"
          aria-label={t("Streamer mode", "Yayıncı modu")}
          data-tip={t("Streamer mode · Full chat and links without video", "Yayıncı modu · Video olmadan tam sohbet ve bağlantılar")}
          onClick={() => enterStreamer(ch.slug)}
        >
          <span>{t("Streamer mode", "Yayıncı modu")}</span>
        </Button>
      )}
      <IconButton
        icon={bell ? "bellOn" : "bell"}
        tip={bell ? t("Turn off live notifications", "Canlı bildirimini kapat") : t("Notify me when live", "Yayına girince haber ver")}
        active={bell}
        onClick={() =>
          toast(toggleBell(ch)
            ? t(`You'll be notified when ${ch.name} goes live`, `${ch.name} yayına girince haber vereceğim`)
            : t(`Notifications turned off for ${ch.name}`, `${ch.name} için bildirim kapatıldı`))
        }
      />
      {ch.live && (
        <IconButton
          icon="multi"
          tip={together ? t("Open multi-view", "Çoklu izlemeyi aç") : t("Add to multi-view", "Çoklu izlemeye ekle")}
          active={together}
          onClick={() => (together ? openMulti() : addToMulti(ch))}
        />
      )}
      <IconButton icon="more" tip={t("More", "Diğer")} onClick={(e) => openMenu(e.currentTarget, channelMenu(ch), { align: "end" })} />
    </div>
  );
}

function StreamHeader({ ch, source, latest, refresh, shelf, onShelf }: WatchProps & { refresh: () => void; shelf: boolean; onShelf: (open: boolean) => void }) {
  const now = useNow();
  const replay = source && source.kind !== "live" ? source : null;
  const live = replay ? null : ch.live;
  const media = replay?.kind === "vod" ? replay.vod : replay?.clip;
  const title = replay ? sourceTitle(replay) || t("Untitled broadcast", "Adsız yayın") : live?.title;
  const category = media?.category ?? live?.category;
  const language = live?.language;
  const tags = live?.tags.filter((tag) => tag !== category?.name && tag !== language).join(" · ");
  return (
    <div className="watch-summary">
      <header className="watch-header">
        {(title || live) && (
          <div className="watch-headline">
            <h1 data-tip={title}>{title || ch.name}</h1>
            {live && <Audience key={live.id} live={live} refresh={refresh} />}
            {media && replay && (
              <span className="watch-data tnum">
                <b>{replay.kind === "vod" ? t("VOD", "KAYIT") : t("CLIP", "KLİP")}</b>
                <span>{fmtInt(media.views)} {t(media.views === 1 ? "view" : "views", "izlenme")}</span>
                <span>{fmtDate(replay.kind === "vod" ? replay.vod.startedAt : replay.clip.createdAt)}</span>
              </span>
            )}
          </div>
        )}
        <div className="watch-channel">
          <Avatar src={ch.avatar} name={ch.name} size={58} onAir={!!live} />
          <div className="watch-info">
            <div className="watch-name">
              <strong>{ch.name}</strong>
              {ch.verified && <Verified size={18} />}
            </div>
            <div className="watch-meta">
              {category?.slug && <button type="button" data-tip={category.name} onClick={() => navigate({ name: "category", slug: category.slug })}>{category.name}</button>}
              {live?.mature && <span className="watch-mature">18+</span>}
              {language && <span>{LANGUAGES[language] ?? language}</span>}
              <span data-tip={fmtInt(ch.followers)}>
                {fmtCompact(ch.followers)} {t(ch.followers === 1 ? "follower" : "followers", "takipçi")}
              </span>
              {tags && <span className="watch-tags" data-tip={tags}>{tags}</span>}
              {replay?.kind === "clip" && replay.clip.creator && <span>{t("Clipped by", "Klibi oluşturan")} {replay.clip.creator}</span>}
              {!ch.live && <span>{t("Offline", "Çevrimdışı")}{latest && ` · ${t("last live", "son yayın")} ${fmtAgo(latest.startedAt, now)}`}</span>}
            </div>
          </div>
          <HeaderActions ch={ch} source={source} latest={latest} />
        </div>
      </header>
      <KickProgress channel={ch} live={!!live} shelf={shelf} onShelf={onShelf} />
    </div>
  );
}

export function ChannelPage({ slug }: { slug: string }) {
  const q = useChannel(slug);
  const ch = q.data;
  const videos = useQuery<Vod[]>(`videos:${slug}`, () => api.channelVideos(slug), 2 * 60_000);
  const source = usePlayer((s) => s.source?.channel.slug === slug ? s.source : null);
  const me = useMe();
  /** The channel whose point rewards are open. */
  const [shelf, setShelf] = useState<string | null>(null);
  const autoStarted = useRef(false);
  const reload = q.reload;

  // Opening a live channel starts its stream once per visit, unless this channel is already playing.
  useEffect(() => {
    if (!ch || autoStarted.current) return;
    autoStarted.current = true;
    if (ch.live && player.get().source?.channel.slug !== ch.slug) playLive(ch);
  }, [ch]);

  useEffect(() => {
    if (!ch) return;
    return on("channel:live", (p) => {
      if (p.channelId !== ch.id) return;
      if (!p.live) {
        reload();
        return;
      }
      if (!notificationsQuiet()) toast(t(`${ch.name} is live`, `${ch.name} yayına başladı`));
      api.channelGet(ch.slug).then(
        (fresh) => {
          noteChannel(fresh);
          reload();
          const src = player.get().source;
          if (fresh.live && (!src || (src.channel.slug === ch.slug && src.kind === "live"))) playLive(fresh);
        },
        () => reload(),
      );
    });
  }, [ch, reload]);

  if (q.error && !ch) {
    return (
      <Page>
        <ErrorState error={q.error} onRetry={q.reload} />
      </Page>
    );
  }

  if (!ch) {
    return (
      <article className="page watch-page" aria-busy="true">
        <div className="watch-screen">
          <div className="watch-stage watch-loading" />
          <div className="watch-summary">
            <Skel w="62%" h={24} />
            <div className="watch-channel">
              <Skel w={52} h={52} r={26} />
              <Skel w="30%" h={20} />
            </div>
            <Skel w="100%" h={42} />
          </div>
        </div>
      </article>
    );
  }

  const latest = videos.data?.[0] ?? null;
  const categorySlug = ch.live?.category?.slug ?? latest?.category?.slug ?? null;

  return (
    <article className="page watch-page">
      <div className="watch-screen">
        <Stage ch={ch} source={source} latest={latest} />
        <StreamHeader ch={ch} source={source} latest={latest} refresh={reload} shelf={shelf === slug} onShelf={(open) => setShelf(open ? slug : null)} />
      </div>
      <div className="watch-library">
        {me && shelf === slug && <RewardsShelf channel={ch} onClose={() => setShelf(null)} />}
        <ChannelAbout ch={ch} />
        <Videos ch={ch} videos={videos} />
        <Clips ch={ch} />
        <Similar ch={ch} categorySlug={categorySlug} />
      </div>
    </article>
  );
}
