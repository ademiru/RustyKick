import { api } from "../api/commands";
import type { Category, FollowedChannel, LiveCard, Page as P, Vod } from "../api/types";
import { fmtClock, fmtDate } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { useAuthReady, useMe } from "../state/auth";
import { library, useVisible } from "../state/library";
import { playVod, usePlayer, withChannel } from "../state/player";
import { navigate } from "../state/router";
import { CategoryTile, LiveTile, TrackIndex, TrackList, TrackRow, TrackThumb } from "../ui/cards";
import { Button, Carousel, ErrorState, Section, SignInLine, useNow } from "../ui/common";
import { Page, RowSkeletons, TileSkeletons, useFollowed } from "./shared";

type ResumeItem = { vod: Vod; channel: { slug: string; name: string }; progress: number | null };

const RESUME_CHANNELS = 6;

/** Recent broadcasts of followed channels plus VODs the user started here, newest activity first. */
function useResume(followed: FollowedChannel[] | undefined) {
  const recent = useStore(library, (s) => s.recent);
  const progress = useStore(library, (s) => s.progress);
  const slugs = (followed ?? []).slice(0, RESUME_CHANNELS).map((f) => f.slug);
  const remote = useQuery<{ slug: string; name: string; vods: Vod[] }[]>(
    slugs.length ? `resume:${slugs.join(",")}` : null,
    async () => {
      const settled = await Promise.allSettled(slugs.map((s) => api.channelVideos(s)));
      return settled.flatMap((r, i) =>
        r.status === "fulfilled" ? [{ slug: slugs[i], name: followed![i].name, vods: r.value.slice(0, 3) }] : [],
      );
    },
    5 * 60_000,
  );

  const seen = new Set<string>();
  const items: ResumeItem[] = [];
  const pct = (id: string) => {
    const p = progress[id];
    return p && p.d > 0 ? Math.min(1, p.t / p.d) : null;
  };
  for (const r of recent) {
    if (r.type !== "vod" || seen.has(r.id)) continue;
    const p = pct(r.id);
    if (p !== null && p > 0.97) continue;
    seen.add(r.id);
    items.push({
      vod: { id: r.id, title: r.title, startedAt: r.startedAt, durationMs: r.durationMs, views: 0, category: null, thumbnail: r.thumbnail },
      channel: r.channel,
      progress: p,
    });
  }
  const fromFollowed = (remote.data ?? [])
    .flatMap((c) => c.vods.map((vod) => ({ vod, channel: { slug: c.slug, name: c.name }, progress: pct(vod.id) })))
    .filter((i) => !seen.has(i.vod.id))
    .sort((a, b) => Date.parse(b.vod.startedAt) - Date.parse(a.vod.startedAt));
  // Continuing is only for what was started; broadcasts nobody opened are news.
  const all = [...items, ...fromFollowed];
  return {
    started: all.filter((i) => i.progress !== null && i.progress <= 0.97).slice(0, 6),
    fresh: all.filter((i) => i.progress === null).slice(0, 8),
    loading: remote.loading && items.length === 0,
  };
}

function Broadcasts({ title, items, loading }: { title: string; items: ResumeItem[]; loading: boolean }) {
  const current = usePlayer((s) => (s.source?.kind === "vod" ? s.source.vod.id : null));
  if (!loading && items.length === 0) return null;
  return (
    <Section title={title}>
      <TrackList
        cols="28px minmax(0,1fr) 110px 96px"
        optional={[2]}
        head={["#", t("Title", "Başlık"), t("Date", "Tarih"), <span className="ta-r">{t("Duration", "Süre")}</span>]}
      >
        {loading ? (
          <RowSkeletons n={4} cols={4} />
        ) : (
          items.map((it, i) => (
            <TrackRow
              key={it.vod.id}
              tall
              current={current === it.vod.id}
              onClick={() =>
                void withChannel(it.channel.slug, (ch) => {
                  void playVod(ch, it.vod);
                  navigate({ name: "channel", slug: ch.slug });
                })
              }
            >
              <TrackIndex n={i + 1} current={current === it.vod.id} />
              <span className="track-main" role="cell">
                <TrackThumb src={it.vod.thumbnail} />
                <span className="track-text">
                  <span className="track-title">{it.vod.title || t("Untitled broadcast", "Adsız yayın")}</span>
                  <span className="track-sub">
                    {it.channel.name}
                    {it.vod.category && ` · ${it.vod.category.name}`}
                  </span>
                </span>
              </span>
              <span className="track-muted tnum" role="cell">
                {fmtDate(it.vod.startedAt)}
              </span>
              <span className="track-muted tnum ta-r" role="cell">
                {it.progress !== null ? (
                  <span className="resume">
                    <span className="resume-bar" style={{ ["--p" as string]: String(it.progress) }} />
                    {fmtClock((it.vod.durationMs / 1000) * (1 - it.progress))}
                  </span>
                ) : (
                  fmtClock(it.vod.durationMs / 1000)
                )}
              </span>
            </TrackRow>
          ))
        )}
      </TrackList>
    </Section>
  );
}

function Resume({ followed }: { followed: FollowedChannel[] | undefined }) {
  const { started, fresh, loading } = useResume(followed);
  return (
    <>
      <Broadcasts title={t("Continue watching", "Kaldığın yerden")} items={started} loading={false} />
      <Broadcasts title={t("Recent broadcasts", "Son yayınlar")} items={fresh} loading={loading} />
    </>
  );
}

export function Home() {
  const visible = useVisible();
  const me = useMe();
  const ready = useAuthReady();
  const now = useNow();
  const followed = useFollowed();
  const cats = useQuery<Category[]>("categories", api.categoriesTop, 2 * 60_000);
  const popular = useQuery<P<LiveCard>>("livestreams::", () => api.livestreams({}), 60_000);
  const liveFollowed = (followed.data ?? []).filter((f) => f.live);

  return (
    <Page>
      {ready && !me && <SignInLine text={t("Sign in to see the channels you follow here.", "Takip ettiğin kanalları burada görmek için giriş yap.")} />}
      {me && (followed.loading || liveFollowed.length > 0) && (
        <Carousel title={t("Live channels you follow", "Takip ettiklerin canlı")} className="carousel-video">
          {followed.loading ? (
            <TileSkeletons n={4} />
          ) : (
            liveFollowed.map((f) => (
              <LiveTile
                key={f.slug}
                now={now}
                card={{
                  slug: f.slug,
                  name: f.name,
                  avatar: f.avatar,
                  title: f.live!.title,
                  category: f.live!.category,
                  viewers: f.live!.viewers,
                  startedAt: f.live!.startedAt,
                  thumbnail: f.live!.thumbnail,
                }}
              />
            ))
          )}
        </Carousel>
      )}
      {me && followed.error && <ErrorState error={followed.error} onRetry={followed.reload} compact />}
      <Resume followed={followed.data} />
      <Carousel title={t("Popular categories", "Popüler kategoriler")} className="carousel-box">
        {cats.error ? (
          <ErrorState error={cats.error} onRetry={cats.reload} compact />
        ) : cats.data ? (
          cats.data.filter(visible.category).slice(0, 20).map((c) => <CategoryTile key={c.id} category={c} />)
        ) : (
          <TileSkeletons n={8} box />
        )}
      </Carousel>
      <Section
        title={t("Popular now", "Şu an popüler")}
        right={
          <Button variant="quiet" onClick={() => navigate({ name: "categories" })}>
            {t("Categories", "Kategoriler")}
          </Button>
        }
      >
        {popular.error ? (
          <ErrorState error={popular.error} onRetry={popular.reload} />
        ) : (
          <div className="grid grid-video">
            {popular.data ? (
              popular.data.items.filter(visible.channel).slice(0, 18).map((c) => <LiveTile key={c.slug} card={c} now={now} />)
            ) : (
              <TileSkeletons n={8} />
            )}
          </div>
        )}
      </Section>
    </Page>
  );
}
