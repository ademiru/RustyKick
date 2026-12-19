import type { MouseEvent, ReactNode } from "react";
import type { Category, Clip } from "../api/types";
import { fmtClock, fmtCompact, fmtInt, uptime } from "../lib/format";
import { t } from "../lib/i18n";
import { categoryMenu, channelMenu } from "../state/actions";
import type { ChannelRef } from "../state/library";
import { navigate } from "../state/router";
import { Avatar, Img, LiveDot } from "./common";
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

export function LiveTile({ card, now, showCategory = true }: { card: LiveTileData; now: number; showCategory?: boolean }) {
  return (
    <button
      type="button"
      className="tile"
      onClick={() => navigate({ name: "channel", slug: card.slug })}
      onContextMenu={channelContext(card)}
    >
      <Thumb src={card.thumbnail} ratio="video" />
      <span className="tile-row">
        <Avatar src={card.avatar} name={card.name} size={28} />
        <span className="tile-text">
          <span className="tile-title" data-tip={card.title.length > 40 ? card.title : undefined}>
            {card.title || card.name}
          </span>
          <span className="tile-sub">
            {card.name}
            {showCategory && card.category && <> · {card.category.name}</>}
          </span>
          <span className="tile-sub tnum">
            <LiveDot /> {card.viewersHidden ? t("Viewer count hidden", "İzleyici gizli") : fmtInt(card.viewers)} · {uptime(card.startedAt, now)}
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
        <span className="tile-title">{category.name}</span>
        {category.viewers !== undefined && (
          <span className="tile-sub tnum">{fmtCompact(category.viewers)} {t(category.viewers === 1 ? "viewer" : "viewers", "izleyici")}</span>
        )}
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
    <button type="button" className="tile" data-current={current ? "" : undefined} onClick={onPlay}>
      <Thumb src={clip.thumbnail} ratio="video">
        <span className="thumb-play">
          <Icon name={current ? "volume" : "play"} size={14} />
        </span>
      </Thumb>
      <span className="tile-text">
        <span className="tile-title">{clip.title}</span>
        <span className="tile-sub tnum">
          {showChannel ? `${showChannel} · ` : ""}
          {fmtCompact(clip.views)} {t(clip.views === 1 ? "view" : "views", "izlenme")} · {fmtClock(clip.durationS)}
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

