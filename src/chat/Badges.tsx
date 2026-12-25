import { memo, useState } from "react";
import type { Badge, SubscriberBadge } from "../api/types";
import { locale, t } from "../lib/i18n";
import { splitBadges } from "./badgeLimit";

// Kick provides v1 role names but no image URLs. Their matching static artwork
// is in badges.css. V2 badges use the individual image URL sent with the message.
const roles: Record<string, string> = {
  broadcaster: t("Broadcaster", "Yayıncı"),
  moderator: t("Moderator", "Moderatör"),
  vip: "VIP",
  og: "OG",
  founder: t("Founder", "Kurucu"),
  verified: t("Verified", "Doğrulanmış"),
  staff: t("Kick staff", "Kick ekibi"),
  sidekick: t("Sidekick · Community helper", "Sidekick · Topluluk yardımcısı"),
  bot: "Bot",
  chat_identity: t("Chat identity", "Sohbet kimliği"),
  subscriber: t("Subscriber", "Abone"),
};

export const roleLabel = (type: string) => roles[type] ?? (type === "sub_gifter" ? t("Sub gifter", "Abonelik hediye eden") : type);

const giftTiers = [
  5000, 4000, 3000, 2000, 1000, 950, 900, 850, 800, 750, 700, 650, 600, 550,
  500, 450, 400, 350, 300, 250, 200, 150, 100, 50, 25, 10, 5, 1,
];

function artwork({ type, count }: Badge) {
  if (type === "sub_gifter") return `gift-${giftTiers.find((min) => min <= (count || 1))}`;
  if (type === "level" && count != null) return "level";
  return typeof roles[type] === "string" ? type : "chat_identity";
}

function labelFor({ type, text, count }: Badge): string {
  switch (type) {
    case "level":
      return count == null ? t("Level", "Seviye") : t(`Level ${count}`, `Seviye ${count}`);
    case "subscriber":
      return count
        ? t(`Subscriber · ${count} ${count === 1 ? "month" : "months"}`, `Abone · ${count} ay`)
        : t("Subscriber", "Abone");
    case "sub_gifter":
      return count
        ? t(`Gifted ${count} ${count === 1 ? "subscription" : "subscriptions"}`, `${count} abonelik hediye etti`)
        : t("Sub gifter", "Abonelik hediye eden");
    case "kicks_gifter": {
      if (count == null) return t("KICKs gifter", "KICKs hediye eden");
      const quantity = count.toLocaleString(locale);
      return t(`Gifted ${quantity} KICKs`, `${quantity} KICKs hediye etti`);
    }
    case "kick_founder22": return t("KICK Founder 22", "KICK Kurucusu 22");
    case "kick_whale": return t("KICK Whale", "KICK Balinası");
    case "early_follower": return t("Early follower", "İlk takipçilerden");
    case "rs_ags_blade": return "RuneScape Armadyl Godsword";
    default: return typeof roles[type] === "string" ? roles[type] : text || type;
  }
}

export const badgeLabel = (badge: Badge) => labelFor(badge) + (badge.tier ? t(` · Tier ${badge.tier}`, ` · Kademe ${badge.tier}`) : "");

function BadgeIcon({ badge, src }: { badge: Badge; src: string | undefined }) {
  const [failed, setFailed] = useState<string>();
  const art = src && failed !== src ? undefined : artwork(badge);
  const label = badgeLabel(badge);
  return (
    <span className="chat-badge" data-art={art} data-tip={label} role="img" aria-label={label}>
      {!art && <img src={src} alt="" draggable={false} referrerPolicy="no-referrer" onError={() => setFailed(src)} />}
      {art === "level" && badge.count}
    </span>
  );
}

/** `limit`: how many to show before "+N"; 0 or left out shows all. */
type BadgeRowProps = { badges: Badge[]; subscriberBadges: SubscriberBadge[] | undefined; limit?: number };

export const BadgeRow = memo(function BadgeRow({ badges, subscriberBadges, limit = 0 }: BadgeRowProps) {
  const { shown, more } = splitBadges(badges, limit);
  const rest = more.map(badgeLabel).join(" · ");
  return (
    <span className="msg-badges">
      {shown.map((badge, i) => {
        // Channel tiers arrive in descending order, with gaps between milestones.
        const custom = badge.type === "subscriber"
          ? subscriberBadges?.find((tier) => tier.months <= (badge.count || 1))
          : undefined;
        return <BadgeIcon key={i} badge={badge} src={custom?.src ?? badge.src ?? undefined} />;
      })}
      {more.length > 0 && <span className="badge-more tnum" data-tip={rest} role="img" aria-label={rest}>+{more.length}</span>}
    </span>
  );
});
