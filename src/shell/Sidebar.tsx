import { useEffect, useMemo, useRef, useState } from "react";
import type { LiveCard } from "../api/types";
import { useDiscoveryStreams } from "../browse/useStreams";
import { useRewards } from "../pages/Rewards";
import { fmtCompact, fmtInt } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { useFollowed } from "../pages/shared";
import { library, useVisible, type ChannelRef } from "../state/library";
import { liveStatus, type LiveInfo } from "../state/live";
import { prefs, type PinSort } from "../state/prefs";
import { navigate, useRoute, type Route } from "../state/router";
import { toast } from "../state/toasts";
import { channelContext } from "../ui/cards";
import { Avatar, IconButton, LiveDot, Skel } from "../ui/common";
import { Icon, type IconName } from "../ui/Icon";
import { openMenu } from "../ui/Menu";

function NavItem({ icon, label, to, active, count, ready }: {
  icon: IconName;
  label: string;
  to: Route;
  active: boolean;
  count?: number;
  /** The count is things waiting to be claimed, not channels live. */
  ready?: boolean;
}) {
  return (
    <button
      type="button"
      className="rk-destination"
      aria-current={active ? "page" : undefined}
      onClick={() => navigate(to)}
    >
      <Icon name={icon} size={21} />
      <span>{label}</span>
      {!!count && <span className="rk-count" data-ready={ready ? "" : undefined}>{ready ? <span className="rk-ready-dot" /> : <LiveDot />}{fmtInt(count)}</span>}
    </button>
  );
}

type Stream = Pick<LiveInfo, "title" | "viewers"> & Partial<Pick<LiveCard, "viewersHidden" | "category">>;
type LiveRow = { channel: ChannelRef; stream: Stream };

function ChannelRow({ channel, stream, active }: {
  channel: ChannelRef;
  stream: Stream | null | undefined;
  active: boolean;
}) {
  const subtitle = stream ? stream.category?.name || stream.title : stream === null ? t("Offline", "Çevrimdışı") : null;
  const audience = stream && (stream.viewersHidden
    ? t("Viewer count hidden", "İzleyici sayısı gizli")
    : `${fmtInt(stream.viewers)} ${t(stream.viewers === 1 ? "viewer" : "viewers", "izleyici")}`);
  return (
    <button
      type="button"
      className="rk-channel"
      aria-current={active ? "page" : undefined}
      data-tip={[channel.name, stream?.title, audience].filter(Boolean).join(" · ")}
      data-tip-side="right"
      onClick={() => navigate({ name: "channel", slug: channel.slug })}
      onContextMenu={channelContext(channel)}
    >
      <Avatar src={channel.avatar} name={channel.name} size={34} />
      <span className="rk-channel-info">
        <strong>{channel.name}</strong>
        {subtitle && <span>{subtitle}</span>}
      </span>
      {stream && (
        <span className="rk-count" aria-label={audience ?? undefined}>
          <LiveDot />{!stream.viewersHidden && fmtCompact(stream.viewers)}
        </span>
      )}
    </button>
  );
}

const SORT_LABEL: Record<PinSort, string> = {
  added: t("Date added", "Eklenme sırası"),
  live: t("Live first", "Canlılar önce"),
  name: t("By name", "Ada göre"),
};

function Pinned({ pinned, open, activeSlug }: { pinned: ChannelRef[]; open: boolean; activeSlug: string | null }) {
  const live = useStore(liveStatus, (s) => s.map);
  const sort = useStore(prefs, (s) => s.pinSort);
  const list = !open || sort === "added" ? pinned : [...pinned].sort((a, b) => {
    if (sort === "live") {
      const d = Number(!!live[b.slug]?.live) - Number(!!live[a.slug]?.live);
      if (d) return d;
    }
    return a.name.localeCompare(b.name, locale);
  });
  return (
    <section>
      <div className="rk-rail-heading">
        <button type="button" aria-expanded={open} onClick={() => prefs.set({ pinsOpen: !open })}>
          <Icon name="pin" size={15} />
          {t("Pinned", "Sabitlenenler")}
          <Icon name={open ? "chevronDown" : "chevronRight"} size={14} />
        </button>
        <IconButton
          variant="glyph"
          icon="sort"
          tip={t("Sort", "Sırala")}
          tipSide="right"
          onClick={(e) => openMenu(
            e.currentTarget,
            (Object.keys(SORT_LABEL) as PinSort[]).map((k) => ({
              label: SORT_LABEL[k],
              checked: sort === k,
              onSelect: () => prefs.set({ pinSort: k }),
            })),
          )}
        />
      </div>
      {open && list.map((channel) => {
        const info = live[channel.slug];
        return (
          <ChannelRow
            key={channel.slug}
            channel={channel}
            active={activeSlug === channel.slug}
            stream={info && !info.live ? null : info}
          />
        );
      })}
    </section>
  );
}

function LiveGroup({ title, rows, activeSlug, loading, retry, limit, collapsed, onCollapse }: {
  title: string;
  rows: LiveRow[];
  activeSlug: string | null;
  loading: boolean;
  retry?: () => void;
  limit: number;
  /** Given together with `onCollapse`, the heading folds the group away. */
  collapsed?: boolean;
  onCollapse?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  // A folded group keeps its heading: it is the only way to unfold it again.
  if (!rows.length && !loading && !retry && !collapsed) return null;
  return (
    <section aria-busy={loading}>
      {onCollapse ? (
        <button type="button" className="rk-rail-heading rk-rail-toggle" aria-expanded={!collapsed} onClick={onCollapse}>
          {title}
          <Icon name="chevronDown" size={14} />
        </button>
      ) : (
        <h2 className="rk-rail-heading">{title}</h2>
      )}
      {collapsed ? null : <>
      {loading && [0, 1, 2].map((i) => (
        <div key={i} className="rk-channel" aria-hidden="true">
          <Skel w={34} h={34} r={17} />
          <span className="rk-channel-info"><Skel w="66%" h={12} /><Skel w="48%" h={9} /></span>
        </div>
      ))}
      {!rows.length && retry && (
        <button type="button" className="rk-more" onClick={retry}>
          <Icon name="refresh" size={15} />{t("Try again", "Tekrar dene")}
        </button>
      )}
      {(expanded || rows.length <= limit ? rows : rows.slice(0, limit)).map(({ channel, stream }) => (
        <ChannelRow key={channel.slug} channel={channel} stream={stream} active={activeSlug === channel.slug} />
      ))}
      {rows.length > limit && (
        <button type="button" className="rk-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? t("Show less", "Daha az göster") : t("Show more", "Daha fazla göster")}
          <Icon name="chevronDown" size={15} />
        </button>
      )}
      </>}
    </section>
  );
}

export function Sidebar() {
  const route = useRoute();
  const activeSlug = route.name === "channel" ? route.slug : null;
  const pinned = useStore(library, (s) => s.pinned);
  const open = useStore(prefs, (s) => s.pinsOpen);
  const visible = useVisible();
  const followed = useFollowed();
  const suggestedOpen = useStore(prefs, (s) => s.suggestedOpen);
  const { claimable, challenges, drops } = useRewards();
  const recheck = challenges.reload;
  const recheckDrops = drops.reload;
  // Chests fill up while watching; look again every five minutes so the count shows up on its own.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) return;
      recheck();
      recheckDrops();
    }, 5 * 60_000);
    return () => window.clearInterval(id);
  }, [recheck, recheckDrops]);
  // A chest that fills up while watching is announced once.
  const announced = useRef(claimable);
  useEffect(() => {
    if (claimable > announced.current) {
      toast(t("A reward is ready to claim", "Alınmayı bekleyen bir ödül var"), {
        label: t("Open", "Aç"),
        run: () => navigate({ name: "rewards" }),
      });
    }
    announced.current = claimable;
  }, [claimable]);
  // Same language choice and page as the home page; nothing is fetched while folded away.
  const popular = useDiscoveryStreams(suggestedOpen);
  const refresh = popular.reload;
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 120_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  const { following, suggested, count } = useMemo(() => {
    const seen = new Set<string>();
    const following: LiveRow[] = [];
    const suggested: LiveRow[] = [];
    let count = 0;
    if (open) for (const p of pinned) seen.add(p.slug);
    for (const channel of followed.data ?? []) {
      const stream = channel.live;
      if (stream && visible.channel({ slug: channel.slug, category: stream.category })) {
        count++;
        if (!seen.has(channel.slug)) following.push({ channel, stream });
      }
      seen.add(channel.slug);
    }
    for (const channel of popular.items ?? []) {
      if (seen.has(channel.slug)) continue;
      suggested.push({ channel, stream: channel });
      seen.add(channel.slug);
      if (suggested.length === 12) break;
    }
    return { following, suggested, count };
  }, [pinned, open, followed.data, popular.items, visible]);

  return (
    <nav className="sidebar" lang={locale} aria-label={t("Navigation", "Gezinme")}>
      <div className="rk-destinations">
        <NavItem icon="home" label={t("Home", "Ana sayfa")} to={{ name: "home" }} active={route.name === "home"} />
        <NavItem icon="heart" label={t("Following", "Takip edilenler")} to={{ name: "following" }} active={route.name === "following"} count={count} />
        <NavItem icon="grid" label={t("Categories", "Kategoriler")} to={{ name: "categories" }} active={route.name === "categories" || route.name === "category"} />
        <NavItem icon="clip" label={t("Clips", "Klipler")} to={{ name: "clips" }} active={route.name === "clips"} />
        <NavItem icon="history" label={t("Recently watched", "Son izlenenler")} to={{ name: "recent" }} active={route.name === "recent"} />
        <NavItem icon="gift" label={t("Rewards", "Ödüller")} to={{ name: "rewards" }} active={route.name === "rewards"} count={claimable} ready />
      </div>
      {!!pinned.length && <Pinned pinned={pinned} open={open} activeSlug={activeSlug} />}
      <LiveGroup
        title={t("Followed channels", "Takip ettiklerin")}
        rows={following}
        activeSlug={activeSlug}
        loading={followed.loading}
        retry={followed.error && !followed.data ? followed.reload : undefined}
        limit={5}
      />
      <LiveGroup
        title={t("Suggested channels", "Önerilen kanallar")}
        rows={suggested}
        activeSlug={activeSlug}
        loading={suggestedOpen && popular.loading}
        retry={popular.error && !popular.items ? refresh : undefined}
        limit={7}
        collapsed={!suggestedOpen}
        onCollapse={() => prefs.set({ suggestedOpen: !suggestedOpen })}
      />
    </nav>
  );
}
