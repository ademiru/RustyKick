import { useEffect, useRef, useState } from "react";
import { api } from "../api/commands";
import { on } from "../api/events";
import type { Channel as Ch, Clip, LiveCard, Page as P, Vod } from "../api/types";
import { fmtAgo, fmtClock, fmtCompact, fmtDate, fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery, type Query } from "../lib/query";
import { useStore } from "../lib/store";
import { channelMenu } from "../state/actions";
import { toggleFollow } from "../state/follow";
import { library, refreshRef, toggleBell, useVisible } from "../state/library";
import { noteChannel } from "../state/live";
import { endLive, playClip, playLive, playVod, player, sourceTitle, togglePlay, usePlayer } from "../state/player";
import { navigate, scrollToTop } from "../state/router";
import { toast } from "../state/toasts";
import { VideoSurface } from "../shell/VideoSurface";
import { ChannelBubble, ClipTile, TrackIndex, TrackList, TrackRow, TrackThumb } from "../ui/cards";
import { Avatar, Button, Carousel, ErrorState, IconButton, Img, Section, Skel, Verified, useNow } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { Page, RowSkeletons, TileSkeletons } from "./shared";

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

function Stage({ ch }: { ch: Ch }) {
  const ours = usePlayer((s) => s.source?.channel.slug === ch.slug);

  if (ours) return <VideoSurface slot="stage" className="stage" />;

  if (ch.live)
    return (
      <button type="button" className="stage stage-idle" onClick={() => playLive(ch)}>
        <Img src={ch.live.thumbnail} className="stage-img" />
        <span className="stage-cta">
          <Icon name="play" size={16} />
          {t("Watch live", "Yayını izle")}
        </span>
      </button>
    );

  return (
    <div className="stage stage-offline">
      <Img src={ch.banner} className="stage-img stage-dim" />
      <span className="stage-offline-text">
        <span className="stage-offline-title">{t(`${ch.name} is offline`, `${ch.name} şu an çevrimdışı`)}</span>
      </span>
    </div>
  );
}

function Caption({ ch }: { ch: Ch }) {
  const text = usePlayer((s) => (s.source?.channel.slug === ch.slug ? sourceTitle(s.source) : (ch.live?.title ?? "")));
  return text ? <p className="stage-caption">{text}</p> : null;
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
        <TrackList
          cols="28px minmax(0,1fr) 100px 90px 72px"
          optional={[2, 3]}
          head={["#", t("Title", "Başlık"), t("Date", "Tarih"), <span className="ta-r">{t("Views", "İzlenme")}</span>, <span className="ta-r">{t("Duration", "Süre")}</span>]}
        >
          {videos.loading ? (
            <RowSkeletons n={5} cols={5} />
          ) : (
            shown.map((v, i) => {
              const p = progress[v.id];
              const pct = p && p.d > 0 && p.t > 10 && p.t < p.d - 30 ? p.t / p.d : null;
              return (
                <TrackRow
                  key={v.id}
                  tall
                  current={current === v.id}
                  onClick={() => {
                    void playVod(ch, v);
                    scrollToTop();
                  }}
                >
                  <TrackIndex n={i + 1} current={current === v.id} />
                  <span className="track-main" role="cell">
                    <TrackThumb src={v.thumbnail} />
                    <span className="track-text">
                      <span className="track-title">{v.title || t("Untitled broadcast", "Adsız yayın")}</span>
                      <span className="track-sub">{v.category?.name ?? t("No category", "Kategori yok")}</span>
                    </span>
                  </span>
                  <span className="track-muted tnum" role="cell">
                    {fmtDate(v.startedAt)}
                  </span>
                  <span className="track-muted tnum ta-r" role="cell">
                    {fmtCompact(v.views)}
                  </span>
                  <span className="track-muted tnum ta-r" role="cell">
                    {pct !== null ? (
                      <span className="resume">
                        <span className="resume-bar" style={{ ["--p" as string]: String(pct) }} />
                        {fmtClock(v.durationMs / 1000)}
                      </span>
                    ) : (
                      fmtClock(v.durationMs / 1000)
                    )}
                  </span>
                </TrackRow>
              );
            })
          )}
        </TrackList>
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
  const similar = useQuery<P<LiveCard>>(
    categorySlug ? `livestreams:${categorySlug}:` : null,
    () => api.livestreams({ category: categorySlug! }),
    60_000,
  );
  const list = (similar.data?.items ?? []).filter((c) => c.slug !== ch.slug && visible.channel({ slug: c.slug })).slice(0, 16);
  if (!categorySlug || (similar.data && list.length === 0) || (similar.error && !similar.data)) return null;
  return (
    <Carousel title={t("Similar channels", "Benzer kanallar")} className="carousel-bubbles">
      {similar.data
        ? list.map((c) => <ChannelBubble key={c.slug} channel={c} viewers={c.viewersHidden ? undefined : c.viewers} />)
        : Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="bubble">
              <Skel w={82} h={82} r={41} />
              <Skel w={60} h={10} />
            </span>
          ))}
    </Carousel>
  );
}

function BroadcastClock({ start }: { start: string }) {
  const now = useNow(1000);
  return <span className="broadcast-clock" data-tip={t("Stream uptime", "Yayın süresi")}>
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
    <div className="broadcast-data tnum">
      {samples.length >= 3 && (
        <span
          className="audience-trend"
          data-tip={`${t(`Last ${samples.length} samples`, `Son ${samples.length} ölçüm`)} · ${delta > 0 ? "+" : ""}${fmtInt(delta)} ${t(Math.abs(delta) === 1 ? "viewer" : "viewers", "izleyici")}`}
        >
          <svg viewBox="0 0 78 26" aria-hidden="true">
            <polyline fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round"
              points={samples.map((n, i) => `${2 + i * 74 / (samples.length - 1)},${range ? 23 - (n - low) * 20 / range : 13}`).join(" ")} />
          </svg>
        </span>
      )}
      <span className="audience" data-tip={t("Watching now", "Şu anda izleyenler")}>
        <Icon name="users" size={18} />
        <strong>{fmtInt(live.viewers)}</strong>
        <span>{t(live.viewers === 1 ? "viewer" : "viewers", "izleyici")}</span>
      </span>
      <BroadcastClock start={live.startedAt} />
    </div>
  );
}

function HeaderActions({ ch, latest }: { ch: Ch; latest: Vod | null }) {
  const bell = useStore(library, (s) => s.bells.some((b) => b.slug === ch.slug));
  const ours = usePlayer((s) => s.source?.channel.slug === ch.slug);
  const kind = usePlayer((s) => s.source?.kind);
  const phase = usePlayer((s) => s.phase);
  const following = !!ch.following;
  const followLabel = following ? t("Following", "Takip ediliyor") : t("Follow", "Takip et");
  const playingHere = ours && (phase === "playing" || phase === "waiting");

  let primary: { label: string; icon: "play" | "pause"; run: () => void } | null = null;
  if (ch.live) {
    primary =
      ours && kind === "live"
        ? { label: playingHere ? t("Pause", "Duraklat") : t("Watch", "İzle"), icon: playingHere ? "pause" : "play", run: togglePlay }
        : { label: t("Watch", "İzle"), icon: "play", run: () => playLive(ch) };
  } else if (latest) {
    primary =
      ours && kind === "vod"
        ? { label: playingHere ? t("Pause", "Duraklat") : t("Resume", "Devam et"), icon: playingHere ? "pause" : "play", run: togglePlay }
        : { label: t("Latest broadcast", "Son yayın"), icon: "play", run: () => void playVod(ch, latest) };
  }

  return (
    <>
      <IconButton icon="more" tip={t("More", "Diğer")} onClick={(e) => openMenu(e.currentTarget, channelMenu(ch), { align: "end" })} />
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
      <Button
        icon={following ? "heartFill" : "heart"}
        className={`btn-collapse ${following ? "is-following" : ""}`}
        data-tip={followLabel}
        onClick={() => void toggleFollow(ch.slug, ch.name, following)}
      >
        <span className="btn-label">{followLabel}</span>
      </Button>
      {primary && (
        <Button variant="primary" icon={primary.icon} onClick={primary.run}>
          {primary.label}
        </Button>
      )}
    </>
  );
}

export function ChannelPage({ slug }: { slug: string }) {
  const q = useChannel(slug);
  const ch = q.data;
  const videos = useQuery<Vod[]>(`videos:${slug}`, () => api.channelVideos(slug), 2 * 60_000);
  const now = useNow();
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
        if (player.get().source?.channel.slug === ch.slug) endLive();
        reload();
        return;
      }
      toast(t(`${ch.name} is live`, `${ch.name} yayına başladı`));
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
      <Page wide>
        <header className="page-head">
          <Skel w={36} h={36} r={18} />
          <div className="page-head-text">
            <Skel w={140} h={13} />
            <Skel w={260} h={10} />
          </div>
        </header>
        <div className="stage stage-skel" />
      </Page>
    );
  }

  const latest = videos.data?.[0] ?? null;
  const categorySlug = ch.live?.category?.slug ?? latest?.category?.slug ?? null;
  const category = ch.live?.category;

  return (
    <Page wide>
      <header className="broadcast-head">
        <Avatar src={ch.avatar} name={ch.name} size={44} />
        <div className="broadcast-info">
          <h1>
            <span>{ch.name}</span>
            {ch.verified && <Verified size={15} />}
            {ch.live && <small><i className="live-dot" />{t("LIVE", "CANLI")}</small>}
          </h1>
          <div className="broadcast-meta">
            <span>{fmtCompact(ch.followers)} {t(ch.followers === 1 ? "follower" : "followers", "takipçi")}</span>
            {category?.slug && <button type="button" onClick={() => navigate({ name: "category", slug: category.slug })}>{category.name}</button>}
            {!ch.live && <span>{t("Offline", "Çevrimdışı")}{latest && ` · ${t("last live", "son yayın")} ${fmtAgo(latest.startedAt, now)}`}</span>}
          </div>
        </div>
        {ch.live && <Audience key={`${ch.id}:${ch.live.startedAt}`} live={ch.live} refresh={reload} />}
        <div className="page-actions"><HeaderActions ch={ch} latest={latest} /></div>
      </header>
      <Stage ch={ch} />
      <Caption ch={ch} />
      <Videos ch={ch} videos={videos} />
      <Clips ch={ch} />
      <Similar ch={ch} categorySlug={categorySlug} />
    </Page>
  );
}
