import { useState, type MouseEvent, type ReactNode } from "react";
import { LivePreview } from "./LivePreview";
import type { Category, Clip, Vod } from "../api/types";
import { fmtClock, fmtCompact, fmtDate, fmtInt, uptime } from "../lib/format";
import { t } from "../lib/i18n";
import { categoryMenu, channelMenu } from "../state/actions";
import type { ChannelRef } from "../state/library";
import { player, playLive, togglePlay, withChannel } from "../state/player";
import { isOpeningAside, navigate } from "../state/router";
import { Avatar, Img } from "./common";
import { Icon } from "./Icon";
import { openMenu } from "./Menu";

export function channelContext(ref: ChannelRef) {
  return (e: MouseEvent<HTMLElement>) => {
    e.preventDefault();
    openMenu(e.currentTarget, channelMenu(ref));
  };
}

const Thumb = ({ src, ratio, children }: { src: string | null; ratio: "video" | "box"; children?: ReactNode }) => (
  <span className={`thumb thumb-${ratio}`}>
    <Img src={src} fallback={<span className="thumb-empty"><Icon name={ratio === "box" ? "grid" : "tv"} size={16} /></span>} />
    {children}
  </span>
);

export type LiveTileData = {
  slug: string;
  name: string;
  avatar: string | null;
  title: string;
  category: Category | null;
  viewers: number;
  viewersHidden?: boolean;
  startedAt: string;
  thumbnail: string | null;
};

/** Channel visits normally auto-start, except when that channel already owns the player. */
export function watchLive(slug: string) {
  if (isOpeningAside()) {
    navigate({ name: "channel", slug });
    return;
  }
  const { source, phase } = player.get();
  if (source?.channel.slug === slug) {
    if (source.kind !== "live") {
      void withChannel(slug, (ch) => {
        if (ch.live && player.get().source === source) playLive(ch);
      });
    } else if (phase === "paused") {
      togglePlay();
    }
  }
  navigate({ name: "channel", slug });
}

export function LiveBadge() {
  return <span className="stream-badge">{t("LIVE", "CANLI")}</span>;
}

export function StreamViewers({ card }: { card: LiveTileData }) {
  return (
    <span className="stream-viewers tnum">
      <Icon name={card.viewersHidden ? "eyeOff" : "eye"} size={15} />
      {card.viewersHidden
        ? t("Viewers hidden", "İzleyici gizli")
        : `${fmtInt(card.viewers)} ${t(card.viewers === 1 ? "viewer" : "viewers", "izleyici")}`}
    </span>
  );
}

export function LiveTile({ card, now, showCategory = true, current }: { card: LiveTileData; now: number; showCategory?: boolean; current?: boolean }) {
  const [hovered, setHovered] = useState(false);
  return (
    <button
      type="button"
      className="tile tile-live"
      data-current={current ? "" : undefined}
      onPointerEnter={e => setHovered(e.pointerType === "mouse")}
      onPointerLeave={() => setHovered(false)}
      onClick={() => watchLive(card.slug)}
      onContextMenu={channelContext(card)}
    >
      <Thumb src={card.thumbnail} ratio="video">
        {hovered && <LivePreview slug={card.slug} active />}
        <span className="stream-stats">
          <StreamViewers card={card} />
          {Number.isFinite(Date.parse(card.startedAt)) && (
            <span className="stream-time tnum" data-tip={t("Time live", "Yayın süresi")}>{uptime(card.startedAt, now)}</span>
          )}
        </span>
      </Thumb>
      <span className="tile-row">
        <Avatar src={card.avatar} name={card.name} size={38} />
        <span className="tile-text">
          <span className="tile-title" data-tip={card.title || undefined}>{card.title || card.name}</span>
          <span className="tile-sub">
            <strong>{card.name}</strong>
            {showCategory && card.category && <> · {card.category.name}</>}
          </span>
        </span>
      </span>
    </button>
  );
}

export function CategoryTile({ category }: { category: Category }) {
  return (
    <button type="button" className="tile tile-box"
      onClick={() => navigate({ name: "category", slug: category.slug })}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu(e.currentTarget, categoryMenu(category));
      }}
    >
      <Thumb src={category.thumbnail} ratio="box" />
      <span className="tile-text">
        <span className="tile-title" data-tip={category.name}>{category.name}</span>
        {category.viewers !== undefined && (
          <span className="tile-sub tnum">{fmtCompact(category.viewers)} {t(category.viewers === 1 ? "viewer" : "viewers", "izleyici")}</span>
        )}
      </span>
    </button>
  );
}

export function VodTile({
  vod,
  channel,
  current,
  progress,
  onPlay,
}: {
  vod: Vod;
  channel?: ChannelRef;
  current?: boolean;
  progress?: number | null;
  onPlay: () => void;
}) {
  const title = vod.title || t("Untitled broadcast", "Adsız yayın");
  const length = vod.durationMs / 1000;
  const duration = progress == null ? fmtClock(length) : fmtClock(length * (1 - progress));
  return (
    <button
      type="button"
      className="tile tile-vod"
      data-current={current ? "" : undefined}
      onClick={onPlay}
      onContextMenu={channel && channelContext(channel)}
    >
      <Thumb src={vod.thumbnail} ratio="video">
        {Number.isFinite(Date.parse(vod.startedAt)) && <span className="stream-date">{fmtDate(vod.startedAt)}</span>}
        <span className="thumb-play">
          <Icon name={current ? "volume" : "play"} size={20} />
        </span>
        {length > 0 && (
          <span className="stream-duration tnum">
            {progress == null ? duration : t(`${duration} left`, `${duration} kaldı`)}
          </span>
        )}
        {progress != null && (
          <span className="stream-progress" role="progressbar" aria-label={t("Watched", "İzlenen")} aria-valuenow={Math.round(progress * 100)}>
            <span style={{ width: `${progress * 100}%` }} />
          </span>
        )}
      </Thumb>
      <span className="tile-row">
        {channel && <Avatar src={channel.avatar} name={channel.name} size={38} />}
        <span className="tile-text">
          <span className="tile-title" data-tip={title}>{title}</span>
          <span className="tile-sub">
            {channel
              ? <strong>{channel.name}</strong>
              : `${fmtCompact(vod.views)} ${t(vod.views === 1 ? "view" : "views", "izlenme")}`}
            {vod.category && <> · {vod.category.name}</>}
          </span>
        </span>
      </span>
    </button>
  );
}

export function ClipTile({
  clip,
  current,
  onPlay,
  showChannel,
}: {
  clip: Clip;
  current?: boolean;
  onPlay: () => void;
  showChannel?: string;
}) {
  return (
    <button type="button" className="tile tile-clip" data-current={current ? "" : undefined} onClick={onPlay}>
      <Thumb src={clip.thumbnail} ratio="video">
        <span className="thumb-play">
          <Icon name={current ? "volume" : "play"} size={20} />
        </span>
        <span className="stream-duration tnum">{fmtClock(clip.durationS)}</span>
      </Thumb>
      <span className="tile-text">
        <span className="tile-title" data-tip={clip.title}>{clip.title}</span>
        <span className="tile-sub tnum">
          {showChannel ? `${showChannel} · ` : ""}
          {fmtCompact(clip.views)} {t(clip.views === 1 ? "view" : "views", "izlenme")}
        </span>
      </span>
    </button>
  );
}

export function ChannelBubble({
  channel,
  viewers,
}: {
  channel: ChannelRef;
  /** null = offline, undefined = live with a hidden count. */
  viewers: number | null | undefined;
}) {
  return (
    <button
      type="button"
      className="bubble"
      onClick={() => navigate({ name: "channel", slug: channel.slug })}
      onContextMenu={channelContext(channel)}
    >
      <Avatar src={channel.avatar} name={channel.name} size={82} live={viewers !== null} />
      <span className="tile-title">{channel.name}</span>
      <span className="tile-sub tnum">
        {viewers === null ? t("Offline", "Çevrimdışı") : t("Live", "Canlı")}
        {typeof viewers === "number" && ` · ${fmtInt(viewers)}`}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------- track list

/**
 * Bordered list with a header row. `cols` is a grid-template-columns list (one entry per column,
 * space-separated). `optional` columns (0-based) are dropped when the content island is narrow.
 */
export function TrackList({
  cols,
  head,
  children,
  optional = [],
}: {
  cols: string;
  head: ReactNode[];
  children: ReactNode;
  optional?: number[];
}) {
  const narrow = cols
    .split(" ")
    .filter((_, i) => !optional.includes(i))
    .join(" ");
  return (
    <div
      className={`tracks ${optional.map((i) => `opt-${i + 1}`).join(" ")}`}
      style={{ ["--cols" as string]: cols, ["--cols-narrow" as string]: narrow }}
      role="table"
    >
      <div className="track track-head" role="row">
        {head.map((h, i) => (
          <span key={i} role="columnheader">
            {h}
          </span>
        ))}
      </div>
      {children}
    </div>
  );
}

export function TrackRow({
  children,
  current,
  onClick,
  onContextMenu,
  tall,
}: {
  children: ReactNode;
  current?: boolean;
  onClick?: () => void;
  onContextMenu?: (e: MouseEvent<HTMLElement>) => void;
  tall?: boolean;
}) {
  return (
    <div
      className="track"
      role="row"
      tabIndex={onClick ? 0 : undefined}
      data-current={current ? "" : undefined}
      data-tall={tall ? "" : undefined}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter") onClick();
            }
          : undefined
      }
    >
      {children}
    </div>
  );
}

export function TrackThumb({ src }: { src: string | null }) {
  return (
    <Img
      src={src}
      className="track-thumb"
      fallback={
        <span className="thumb-empty">
          <Icon name="tv" size={14} />
        </span>
      }
    />
  );
}

/** Index cell: number, or a playing glyph on the current row. */
export function TrackIndex({ n, current }: { n: number; current?: boolean }) {
  return (
    <span className="track-index tnum" role="cell">
      {current ? <Icon name="volume" size={14} /> : n}
    </span>
  );
}

