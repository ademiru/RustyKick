import { api } from "../api/commands";
import type { Channel, ChannelStanding } from "../api/types";
import { fmtDate, fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { signIn, useMe } from "../state/auth";
import { usePlayer } from "../state/player";
import { usePresence } from "../state/presence";
import { Icon } from "../ui/Icon";

/** "1 year 3 months", "4 months", "12 days": how long since `iso`. */
function duration(iso: string) {
  const from = new Date(iso);
  const now = new Date();
  const months = (now.getFullYear() - from.getFullYear()) * 12 + now.getMonth() - from.getMonth() - (now.getDate() < from.getDate() ? 1 : 0);
  if (months < 1) {
    const days = Math.max(1, Math.floor((now.getTime() - from.getTime()) / 86_400_000));
    return t(`${days} ${days === 1 ? "day" : "days"}`, `${days} gün`);
  }
  const y = Math.floor(months / 12);
  const m = months % 12;
  const en = [y && `${y} ${y === 1 ? "year" : "years"}`, m && `${m} ${m === 1 ? "month" : "months"}`].filter(Boolean).join(" ");
  const tr = [y && `${y} yıl`, m && `${m} ay`].filter(Boolean).join(" ");
  return t(en, tr);
}

/** The viewer's history with this channel: since when they follow, their subscription, their gifts. */
function Standing({ channel, username }: { channel: Channel; username: string }) {
  const { data } = useQuery<ChannelStanding>(`standing:${channel.slug}:${username}`,
    () => api.channelStanding(channel.id, channel.slug, username), 5 * 60_000);
  if (!data) return null;
  const sub = data.subscription;
  return (
    <>
      {data.followingSince && (
        <span className="kick-fact" data-tip={t(`Following since ${fmtDate(data.followingSince)}`, `${fmtDate(data.followingSince)} tarihinden beri takipte`)}>
          <Icon name="heartFill" size={14} />
          {t(`Following · ${duration(data.followingSince)}`, `Takipte · ${duration(data.followingSince)}`)}
        </span>
      )}
      {(sub || data.subscribedMonths > 0) && (
        <span className="kick-fact" data-on={sub ? "" : undefined}
          data-tip={sub && data.subscriptionEnds ? t(`Ends ${fmtDate(data.subscriptionEnds)}`, `${fmtDate(data.subscriptionEnds)} tarihinde bitiyor`) : undefined}>
          <Icon name="kick" size={14} />
          {sub
            ? t(`Subscribed${sub === "gift" ? " (gift)" : ""}`, `Abone${sub === "gift" ? " (hediye)" : ""}`)
            : t("Former subscriber", "Eski abone")}
          {data.subscribedMonths > 0 && <b>{t(`${data.subscribedMonths} mo`, `${data.subscribedMonths} ay`)}</b>}
        </span>
      )}
      {data.giftedSubs > 0 && (
        <span className="kick-fact">
          <Icon name="gift" size={14} />
          {t(`${fmtInt(data.giftedSubs)} subs gifted`, `${fmtInt(data.giftedSubs)} abonelik hediye etti`)}
        </span>
      )}
    </>
  );
}

/** Channel points, the viewer's standing, and whether watching here is earning Kick level XP. */
export function KickProgress({ channel, live }: { channel: Channel; live: boolean }) {
  const me = useMe();
  const earning = usePresence();
  const here = usePlayer((s) => s.source?.kind === "live" && s.source.channel.slug === channel.slug);
  const { data, error, reload, loading } = useQuery(me ? `points:${channel.slug}:${me.id}` : null,
    () => api.channelPoints(channel.slug), 60_000);
  if (!me && !live) return null;

  return (
    <div className="kick-progress">
      {me && <button type="button" className="kick-points" disabled={loading} onClick={reload}
        data-tip={error ? t("Points unavailable. Retry", "Puan alınamadı. Tekrar dene") : t("Refresh channel points", "Kanal puanını yenile")}>
        <Icon name="star" /><strong>{data == null ? (loading ? "…" : "—") : fmtInt(data)}</strong>
        {t("Channel points", "Kanal puanı")}<Icon name="refresh" size={13} />
      </button>}
      {!live ? null : !me ? (
        <button type="button" className="kick-signin" onClick={() => void signIn()}>
          <Icon name="login" />
          {t("Sign in to earn level XP", "Seviye XP'si için giriş yap")}
        </button>
      ) : (
        <span className="kick-xp" data-on={earning && here ? "" : undefined}
          data-tip={t("Kick credits watch time while this player plays the stream.", "Bu oynatıcı yayını oynattıkça Kick izleme süresini sayar.")}>
          <span className="kick-xp-dot" />
          {earning && here ? t("Earning level XP", "Seviye XP'si kazanılıyor") : t("Play to earn level XP", "XP için yayını oynat")}
        </span>
      )}
      {me && <Standing channel={channel} username={me.username} />}
    </div>
  );
}
