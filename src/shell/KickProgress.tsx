import { useEffect, useState, useRef } from "react";
import { api, toApiError } from "../api/commands";
import type { Channel, ChannelReward } from "../api/types";
import { fmtDate, fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { ulid } from "../lib/ulid";
import { useQuery } from "../lib/query";
import { useStanding } from "../chat/role";
import { handleSessionError, signIn, useMe } from "../state/auth";
import { useWatch } from "../state/presence";
import { XpMeter } from "./XpMeter";
import { toast } from "../state/toasts";
import { Button, IconButton, Skel } from "../ui/common";
import { Icon } from "../ui/Icon";

/** Only what stops you here; the rest of your history with the channel is in About. */
function BanFact({ channel }: { channel: Channel }) {
  const { data } = useStanding(channel);
  if (!data) return null;
  const until = data.ban && !data.ban.permanent && data.ban.until ? Date.parse(data.ban.until) : null;
  const banned = !!data.ban && (data.ban.permanent || (until !== null && until > Date.now()));
  return banned && (
    <span className="kick-fact" data-ban=""
      data-tip={data.ban!.since ? t(`Since ${fmtDate(data.ban!.since)}`, `${fmtDate(data.ban!.since)} tarihinden beri`) : undefined}>
      <Icon name={data.ban!.permanent ? "x" : "clock"} size={14} />
      {data.ban!.permanent ? t("Banned from chat", "Sohbette yasaklısın") : t("Timed out in chat", "Sohbette susturuldun")}
    </span>
  );
}

const usePoints = (channel: Channel) => {
  const me = useMe();
  return useQuery(me ? `points:${channel.slug}:${me.id}` : null, () => api.channelPoints(channel.slug), 60_000);
};

/**
 * The streamer's channel-point rewards: a price list where picking one brings up a single
 * confirmation bar. Spending works exactly like kick.com's. It stands after the screenful that
 * holds the video, so opening it never takes height from the picture.
 */
export function RewardsShelf({ channel, onClose }: { channel: Channel; onClose: () => void }) {
  const { data: points, reload: onSpent } = usePoints(channel);
  const root = useRef<HTMLElement>(null);
  const list = useQuery<ChannelReward[]>(`channel-rewards:${channel.slug}`, () => api.channelRewards(channel.slug), 2 * 60_000);
  const [picked, setPicked] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  /** Kept until Kick accepts, so a retry after a lost answer cannot pay twice. */
  const transactions = useRef(new Map<string, string>());
  const reward = list.data?.find((r) => r.id === picked) ?? null;
  const loaded = !!list.data || !!list.error;
  useEffect(() => {
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.current!.scrollIntoView({ block: "nearest", behavior: smooth ? "smooth" : "auto" });
  }, [loaded, picked]);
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
    <section ref={root} className="cp-shelf" aria-label={t("Channel point rewards", "Kanal puanı ödülleri")}>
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

/** Channel points, whether watching here is earning Kick level XP, and the chest it fills. */
export function KickProgress({ channel, live, shelf, onShelf }: { channel: Channel; live: boolean; shelf: boolean; onShelf: (open: boolean) => void }) {
  const me = useMe();
  const watch = useWatch();
  const here = watch.channel === channel.id && watch.live === channel.live?.id;
  const { data, error, reload, loading } = usePoints(channel);
  if (!me && !live) return null;

  return (
    <div className="kick-progress">
      {me && <button type="button" className="kick-points" aria-expanded={shelf}
        onClick={() => {
          if (!shelf) reload();
          onShelf(!shelf);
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
        <span className="kick-xp tnum" data-playing={here && watch.playing ? "" : undefined}
          data-connected={here && watch.active ? "" : undefined}>
          <XpMeter on={here} detailed />
        </span>
      )}
      {me && <BanFact channel={channel} />}
    </div>
  );
}
