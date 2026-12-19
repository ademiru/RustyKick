import { memo, type ReactNode } from "react";
import type { Badge } from "../api/types";
import { t } from "../lib/i18n";

// Crafted 14 px chat badge glyphs. Each type has one muted colour; shapes are filled
// so they read at small size, with a single dark detail where needed.

type Def = { color: string; label: (b: Badge) => string; glyph: ReactNode };

const DARK = "#0b0b0c";

const DEFS: Record<string, Def> = {
  broadcaster: {
    color: "#d98a8c",
    label: () => t("Broadcaster", "Yayıncı"),
    glyph: (
      <>
        <rect x="1.5" y="4" width="9" height="8" rx="2" />
        <path d="M11.5 7.2 14.5 5.5v5l-3-1.7Z" />
      </>
    ),
  },
  moderator: {
    color: "#86b394",
    label: () => t("Moderator", "Moderatör"),
    glyph: <path d="M8 1.5 13.5 3.5v4.1c0 3.3-2.3 5.8-5.5 6.9-3.2-1.1-5.5-3.6-5.5-6.9V3.5Z" />,
  },
  vip: {
    color: "#d6b56f",
    label: () => "VIP",
    glyph: <path d="M4 2.5h8l2.5 3.5L8 14 1.5 6Z" />,
  },
  og: {
    color: "#c9a27a",
    label: () => "OG",
    glyph: <path d="M2 5l3 2.5L8 3l3 4.5L14 5l-1.2 7.5H3.2Z" />,
  },
  founder: {
    color: "#e0aa78",
    label: () => t("Founder", "Kurucu"),
    glyph: (
      <>
        <circle cx="8" cy="6.5" r="4.5" />
        <path d="M5.2 10 4.5 15 8 13.3 11.5 15l-.7-5Z" />
      </>
    ),
  },
  verified: {
    color: "#86a8d8",
    label: () => t("Verified", "Doğrulanmış"),
    glyph: (
      <>
        <path d="M8 1.5l1.6 1.15 1.95-.1.6 1.85 1.6 1.15-.6 1.85.6 1.85-1.6 1.15-.6 1.85-1.95-.1L8 14.5l-1.6-1.15-1.95.1-.6-1.85-1.6-1.15.6-1.85-.6-1.85 1.6-1.15.6-1.85 1.95.1Z" />
        <path d="M5.6 8.1 7.2 9.6l3.2-3.2" fill="none" stroke={DARK} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  staff: {
    color: "#a995d9",
    label: () => t("Kick staff", "Kick ekibi"),
    glyph: <path d="M8 1.5 13.6 4.75v6.5L8 14.5 2.4 11.25v-6.5Z" />,
  },
  subscriber: {
    color: "#c7a6e0",
    label: (b) => b.count
      ? t(`Subscriber · ${b.count} ${b.count === 1 ? "month" : "months"}`, `Abone · ${b.count} ay`)
      : t("Subscriber", "Abone"),
    glyph: <path d="M8 1.75l1.9 3.9 4.3.6-3.1 3 .75 4.25L8 11.5l-3.85 2 .75-4.25-3.1-3 4.3-.6Z" />,
  },
  sub_gifter: {
    color: "#e09ab8",
    label: (b) => b.count
      ? t(`Gifted ${b.count} ${b.count === 1 ? "subscription" : "subscriptions"}`, `${b.count} abonelik hediye etti`)
      : t("Gifted a subscription", "Abonelik hediye etti"),
    glyph: (
      <>
        <rect x="2" y="6" width="12" height="8" rx="1.5" />
        <rect x="1.5" y="4" width="13" height="3" rx="1" />
        <path d="M7.25 4h1.5v10h-1.5Z" fill={DARK} />
        <path d="M8 4C6.5 1.5 4 1.75 4.5 3.2 4.8 4 6.5 4 8 4Zm0 0c1.5-2.5 4-2.25 3.5-.8C11.2 4 9.5 4 8 4Z" />
      </>
    ),
  },
  bot: {
    color: "#9d9da6",
    label: () => "Bot",
    glyph: (
      <>
        <rect x="2.5" y="4.5" width="11" height="9" rx="2.5" />
        <path d="M7.25 1.75h1.5v3h-1.5Z" />
        <circle cx="6" cy="9" r="1.1" fill={DARK} />
        <circle cx="10" cy="9" r="1.1" fill={DARK} />
      </>
    ),
  },
};

const FALLBACK: Def = {
  color: "#8f8f96",
  label: (b) => b.text || b.type,
  glyph: <circle cx="8" cy="8" r="5" />,
};

export const BadgeIcon = memo(function BadgeIcon({ badge }: { badge: Badge }) {
  const def = DEFS[badge.type] ?? FALLBACK;
  const label = def.label(badge);
  return (
    <svg
      className="badge"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill={def.color}
      data-tip={label}
      role="img"
      aria-label={label}
    >
      {def.glyph}
    </svg>
  );
});

/** Most meaningful first, matching how Kick orders them. */
const ORDER = ["broadcaster", "staff", "moderator", "vip", "og", "founder", "verified", "subscriber", "sub_gifter", "bot"];

export function sortBadges(badges: Badge[]): Badge[] {
  if (badges.length < 2) return badges;
  const rank = (b: Badge) => {
    const i = ORDER.indexOf(b.type);
    return i === -1 ? ORDER.length : i;
  };
  return [...badges].sort((a, b) => rank(a) - rank(b));
}
