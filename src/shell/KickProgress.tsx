import { useState, useRef } from "react";
import { api, toApiError } from "../api/commands";
import type { Channel, ChannelReward } from "../api/types";
import { fmtDate, fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { ulid } from "../lib/ulid";
import { useQuery } from "../lib/query";
import { useStanding } from "../chat/role";
import { openExternal } from "../state/actions";
import { handleSessionError, signIn, useMe } from "../state/auth";
import { usePlayer } from "../state/player";
import { usePresence } from "../state/presence";
import { useXpSession } from "../state/xpSession";
import { XpFlash, XpMeter, xpTip } from "./XpMeter";
import { toast } from "../state/toasts";
import { Button, IconButton, Skel } from "../ui/common";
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
function Standing({ channel }: { channel: Channel }) {
  const { data } = useStanding(channel);
  if (!data) return null;
  const sub = data.subscription;
  const until = data.ban && !data.ban.permanent && data.ban.until ? Date.parse(data.ban.until) : null;
  const banned = !!data.ban && (data.ban.permanent || (until !== null && until > Date.now()));
  return (
    <>
      {banned && (
        <span className="kick-fact" data-ban=""
          data-tip={data.ban!.since ? t(`Since ${fmtDate(data.ban!.since)}`, `${fmtDate(data.ban!.since)} tarihinden beri`) : undefined}>
          <Icon name={data.ban!.permanent ? "x" : "clock"} size={14} />
          {data.ban!.permanent ? t("Banned from chat", "Sohbette yasaklısın") : t("Timed out in chat", "Sohbette susturuldun")}
        </span>
      )}
      {data.followingSince && (
        <span className="kick-fact" data-tip={t(`Following since ${fmtDate(data.followingSince)}`, `${fmtDate(data.followingSince)} tarihinden beri takipte`)}>
          <Icon name="heartFill" size={14} />
          {t(`Free follow · ${duration(data.followingSince)}`, `Ücretsiz takip · ${duration(data.followingSince)}`)}
        </span>
      )}
      {(sub || data.subscribedMonths > 0) && (
        <span className="kick-fact" data-on={sub ? "" : undefined}
          data-tip={sub && data.subscriptionEnds ? t(`Ends ${fmtDate(data.subscriptionEnds)}`, `${fmtDate(data.subscriptionEnds)} tarihinde bitiyor`) : undefined}>
          <Icon name="kick" size={14} />
          {sub === "paid" ? t("Paid subscription", "Ücretli abonelik")
            : sub === "gift" ? t("Gift subscription", "Hediye abonelik")
            : sub ? t("Subscribed", "Abone")
            : t("Former subscriber", "Eski abone")}
          {data.subscribedMonths > 0 && <b>{t(`${data.subscribedMonths} mo`, `${data.subscribedMonths} ay`)}</b>}
        </span>
      )}
      {sub === "paid" && (
        <button
          type="button"
          className="kick-manage"
          onClick={() => openExternal("https://kick.com/transactions/subscriptions")}
          data-tip={t("Manage paid subscriptions on kick.com", "Ücretli aboneliklerini kick.com’da yönet")}
        >
          {t("Manage subscriptions", "Abonelikleri yönet")}
          <Icon name="external" size={14} />
        </button>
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

/**
 * The streamer's channel-point rewards, opened in place under the points: a price list where
 * picking one brings up a single confirmation bar. Spending works exactly like kick.com's.
 */
function RewardsShelf({ channel, points, onSpent, onClose }: {
  channel: Channel;
  points: number | undefined;
  onSpent: () => void;
  onClose: () => void;
}) {
  const list = useQuery<ChannelReward[]>(`channel-rewards:${channel.slug}`, () => api.channelRewards(channel.slug), 2 * 60_000);
  const [picked, setPicked] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  /** Kept until Kick accepts, so a retry after a lost answer cannot pay twice. */
  const transactions = useRef(new Map<string, string>());
  const reward = list.data?.find((r) => r.id === picked) ?? null;
  const missing = reward && points != null ? Math.max(0, reward.cost - points) : 0;

  const redeem = async (r: ChannelReward) => {
    setBusy(true);
    try {
      const transaction = transactions.current.get(r.id) ?? ulid();
      transactions.current.set(r.id, transaction);
      await api.redeemReward(channel.slug, r.id, message, transaction);
      transactions.current.delete(r.id);
      toast(t(`Redeemed “${r.title}”`, `“${r.title}” alındı`));
      setPicked(null);
      setMessage("");
      onSpent();
    } catch (e) {
      const err = toApiError(e);
      const why = err.message.replace(/^HTTP \d+(: )?/, "");
      if (err.kind === "invalid") toast(t("Kick didn’t accept this reward", "Kick bu ödülü kabul etmedi") + (why ? `: ${why}` : ""));
      else handleSessionError(e, t("Couldn’t redeem the reward", "Ödül alınamadı"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="cp-shelf" aria-label={t("Channel point rewards", "Kanal puanı ödülleri")}>
      <header className="cp-head">
        <div>
          <h3>{t("Spend channel points", "Kanal puanı harca")}</h3>
          <span>
            {list.data ? t(`${list.data.length} rewards from ${channel.name}`, `${channel.name} · ${list.data.length} ödül`) : channel.name}
          </span>
        </div>
        <strong className="tnum">{points == null ? "—" : t(`${fmtInt(points)} points`, `${fmtInt(points)} puan`)}</strong>
        <IconButton variant="glyph" icon="x" tip={t("Close", "Kapat")} onClick={onClose} />
      </header>

      {list.error && !list.data ? (
        <p className="cp-empty">{t("Rewards unavailable.", "Ödüller alınamadı.")}</p>
      ) : !list.data ? (
        <div className="cp-grid">{[0, 1, 2, 3].map((i) => <Skel key={i} w="100%" h={58} r={8} />)}</div>
      ) : !list.data.length ? (
        <p className="cp-empty">{t("This channel has no rewards yet.", "Bu kanalın henüz ödülü yok.")}</p>
      ) : (
        <div className="cp-grid" role="listbox" aria-label={t("Rewards", "Ödüller")}>
          {list.data.map((r) => {
            const short = points != null && points < r.cost;
            return (
              <button key={r.id} type="button" role="option" className="cp-reward" aria-selected={picked === r.id}
                disabled={r.paused} data-short={short ? "" : undefined}
                onClick={() => {
                  setPicked(picked === r.id ? null : r.id);
                  setMessage("");
                }}>
                <span className="cp-title">{r.title}</span>
                <span className="cp-cost tnum">
                  {fmtInt(r.cost)}
                  {short && <small>{t(`${fmtInt(r.cost - (points ?? 0))} short`, `${fmtInt(r.cost - (points ?? 0))} eksik`)}</small>}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {reward && (
        <footer className="cp-confirm">
          <div className="cp-confirm-what">
            <strong>{reward.title}</strong>
            {reward.description && <span>{reward.description}</span>}
          </div>
          {reward.inputRequired && (
            <input type="text" maxLength={500} placeholder={reward.prompt || t("Your message", "Mesajın")} value={message}
              onChange={(e) => setMessage(e.target.value)} autoFocus />
          )}
          <Button onClick={() => setPicked(null)}>{t("Cancel", "Vazgeç")}</Button>
          <Button variant="primary" disabled={busy || missing > 0 || (reward.inputRequired && !message.trim())}
            onClick={() => void redeem(reward)}>
            {missing > 0
              ? t(`${fmtInt(missing)} more points needed`, `${fmtInt(missing)} puan daha gerekli`)
              : t(`Redeem · ${fmtInt(reward.cost)}`, `Al · ${fmtInt(reward.cost)} puan`)}
          </Button>
        </footer>
      )}
    </section>
  );
}

/** Channel points, the viewer's standing, and whether watching here is earning Kick level XP. */
export function KickProgress({ channel, live }: { channel: Channel; live: boolean }) {
  const me = useMe();
  const earning = usePresence();
  const { total } = useXpSession();
  const here = usePlayer((s) => s.source?.kind === "live" && s.source.channel.slug === channel.slug);
  const { data, error, reload, loading } = useQuery(me ? `points:${channel.slug}:${me.id}` : null,
    () => api.channelPoints(channel.slug), 60_000);
  const [shelf, setShelf] = useState(false);
  if (!me && !live) return null;

  return (
    <>
      <div className="kick-progress">
        {me && <button type="button" className="kick-points" aria-expanded={shelf}
          onClick={() => {
            if (!shelf) reload();
            setShelf(!shelf);
          }}
          data-tip={error ? t("Points unavailable. Retry", "Puan alınamadı. Tekrar dene") : undefined}>
          <Icon name="star" /><strong>{data == null ? (loading ? "…" : "—") : fmtInt(data)}</strong>
          {t("Channel points", "Kanal puanı")}<Icon name="chevronDown" size={13} />
        </button>}
        {!live ? null : !me ? (
          <button type="button" className="kick-signin" onClick={() => void signIn()}>
            <Icon name="login" />
            {t("Sign in to earn level XP", "Seviye XP'si için giriş yap")}
          </button>
        ) : (
          <span className="kick-xp" data-on={earning && here ? "" : undefined}
            data-tip={earning && here ? xpTip(total) : t("Kick credits watch time while this player plays the stream.", "Bu oynatıcı yayını oynattıkça Kick izleme süresini sayar.")}>
            <XpMeter on={earning && here} />
            {earning && here ? t("is being earned here", "bu yayından kazanılıyor") : t("is earned while it plays", "yayın oynadıkça kazanılır")}
            <XpFlash on={earning && here} />
          </span>
        )}
        {me && <Standing channel={channel} />}
      </div>
      {me && shelf && <RewardsShelf channel={channel} points={data} onSpent={reload} onClose={() => setShelf(false)} />}
    </>
  );
}
