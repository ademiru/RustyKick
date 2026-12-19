import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../api/commands";
import type { Challenge, DropCampaign, InventoryItem, Reveal, Streak } from "../api/types";
import { fmtDate, fmtInt, fmtSpan } from "../lib/format";
import { t } from "../lib/i18n";
import { invalidate, useQuery } from "../lib/query";
import { openExternal } from "../state/actions";
import { handleSessionError, signIn, useMe } from "../state/auth";
import { navigate } from "../state/router";
import { toast } from "../state/toasts";
import { useXpStats } from "../state/xpHistory";
import { Button, EmptyState, ErrorState, Img, Section, Skel, useNow } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Page } from "./shared";

const STATIC = "https://static.kick.com";

const RARITY: Record<string, () => string> = {
  common: () => t("Common", "Sıradan"),
  uncommon: () => t("Uncommon", "Az bulunur"),
  rare: () => t("Rare", "Nadir"),
  epic: () => t("Epic", "Epik"),
  legendary: () => t("Legendary", "Efsanevi"),
  mythic: () => t("Mythic", "Mitik"),
};
const rarity = (r: string | null | undefined) => (r && RARITY[r]?.()) ?? r ?? "";

/** Everything the reward surfaces read, keyed per account so a sign-out never shows another's. */
export function useRewards() {
  const me = useMe();
  const id = me?.id;
  const challenges = useQuery(id ? `challenges:${id}` : null, api.challenges, 2 * 60_000);
  const drops = useQuery(id ? `drops:${id}` : null, api.drops, 5 * 60_000);
  const claimable =
    (challenges.data?.filter((c) => c.status === "claimable").length ?? 0) +
    (drops.data?.reduce((n, c) => n + c.rewards.filter((r) => r.progress >= 1 && !r.claimed).length, 0) ?? 0);
  return { me, challenges, drops, claimable };
}

const refreshAll = (id: number) => ["challenges", "drops", "streak", "inventory", "level"].forEach((k) => invalidate(`${k}:${id}`));

// ---------------------------------------------------------------- level

function LevelCard() {
  const me = useMe()!;
  const level = useQuery(`level:${me.id}`, api.viewerLevel, 60_000);
  const stats = useXpStats();
  const d = level.data;
  const xp = d?.progressXp ?? 0;
  const left = d?.xpToNextLevel ?? 0;
  const pct = xp + left > 0 ? (100 * xp) / (xp + left) : 0;
  const peak = Math.max(4, ...stats.hours);
  return (
    <section className="rw-card rw-level">
      <div className="rw-level-top">
        {d?.badge ? <Img src={d.badge} className="rw-level-badge" /> : <Skel w={56} h={56} r={12} />}
        <div>
          <span className="rw-kicker">{t("Kick level", "Kick seviyesi")}</span>
          <strong className="rw-level-num tnum">{d?.level ?? "—"}</strong>
        </div>
        <div className="rw-level-next">
          <b className="tnum">{fmtInt(left)} XP</b>
          <span>
            {t("to the next level", "sonraki seviyeye")}
            {stats.etaHours != null && ` · ≈ ${fmtSpan(stats.etaHours * 3_600_000)} ${t("of watching", "izleme")}`}
          </span>
        </div>
      </div>
      <div className="rw-bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className="rw-level-stats">
        <span><b className="tnum">+{fmtInt(stats.today)}</b> {t("XP today", "XP bugün")}</span>
        <span><b className="tnum">+{fmtInt(stats.lastHour)}</b> {t("last hour", "son saat")}</span>
        <span><b className="tnum">{fmtInt(xp)}</b> / {fmtInt(xp + left)}</span>
      </div>
      <div className="rw-chart" data-empty={stats.hours.every((v) => !v) ? t("Your XP per hour shows up here as you watch.", "İzledikçe saatlik XP'n burada görünür.") : undefined}
        aria-label={t("XP per hour, last 24 hours", "Son 24 saatte saatlik XP")}>
        {stats.hours.map((v, i) => (
          <span key={i} style={{ height: `${Math.max(2, (100 * v) / peak)}%` }} data-on={v > 0 ? "" : undefined}
            data-tip={`${v} XP · ${t(`${23 - i} h ago`, `${23 - i} sa önce`)}`} />
        ))}
      </div>
      <p className="rw-note">{t("History is kept by RustyKick from its own level readings; Kick has none.", "Geçmişi RustyKick kendi okumalarından tutar; Kick vermez.")}</p>
    </section>
  );
}

// ---------------------------------------------------------------- streak

/** Kick lists only the days that happened; the rest of the week shows as upcoming. */
function weekOf(s: Streak) {
  if (!s.windowEnd || s.windowEnd < s.windowStart || s.windowEnd - s.windowStart > 13) return s.cells;
  return Array.from({ length: s.windowEnd - s.windowStart + 1 }, (_, i) => {
    const number = s.windowStart + i;
    return s.cells.find((c) => c.number === number) ?? { number, status: "upcoming" };
  });
}

function StreakCard() {
  const me = useMe()!;
  const streak = useQuery(`streak:${me.id}`, api.streak, 5 * 60_000);
  const s = streak.data;
  return (
    <section className="rw-card rw-streak">
      <video className="rw-streak-art" src={`${STATIC}/rewards/streaks-battery.webm`} autoPlay loop muted playsInline aria-hidden="true" />
      <span className="rw-kicker">{t("Watch streak", "İzleme serisi")}</span>
      <strong className="rw-streak-num tnum">{s ? s.days : "—"}<small>{t(" days", " gün")}</small></strong>
      <span className="rw-streak-state" data-on={s?.claimedToday ? "" : undefined}>
        <Icon name={s?.claimedToday ? "check" : "clock"} size={14} />
        {s?.claimedToday ? t("Today counted", "Bugün sayıldı") : t("Open today's chest to keep it", "Seriyi korumak için bugünün sandığını aç")}
      </span>
      {s && (
        <ol className="rw-streak-cells">
          {weekOf(s).map((c) => (
            <li key={c.number} data-status={c.status}>
              <span className="tnum">{c.number}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- challenges

function Countdown({ to }: { to: string }) {
  const now = useNow(60_000);
  const ms = Date.parse(to) - now;
  return <>{ms > 0 ? t(`resets in ${fmtSpan(ms)}`, `${fmtSpan(ms)} sonra yenilenir`) : t("resetting", "yenileniyor")}</>;
}

function ChallengeCard({ c, onOpen, busy }: { c: Challenge; onOpen: (c: Challenge) => void; busy: boolean }) {
  const pct = c.threshold ? Math.min(100, (100 * c.progress) / c.threshold) : 0;
  return (
    <article className="rw-chest" data-status={c.status} data-featured={c.featured ? "" : undefined}>
      <div className="rw-chest-art">
        {c.status === "claimed" && c.won?.card ? (
          <Img src={c.won.card} />
        ) : c.animation ? (
          <video src={c.animation} autoPlay loop muted playsInline aria-hidden="true" />
        ) : (
          <Icon name="gift" size={40} />
        )}
      </div>
      <div className="rw-chest-body">
        <span className="rw-kicker">
          {c.recurrence === "daily" ? t("Daily", "Günlük") : c.recurrence === "weekly" ? t("Weekly", "Haftalık") : c.recurrence}
          {c.endsAt && <> · <Countdown to={c.endsAt} /></>}
        </span>
        <h3>{c.name}</h3>
        <div className="rw-bar" data-done={pct >= 100 ? "" : undefined}><span style={{ width: `${pct}%` }} /></div>
        <span className="rw-chest-meta tnum">
          {fmtInt(Math.min(c.progress, c.threshold))} / {fmtInt(c.threshold)} {t("min watched", "dk izlendi")}
        </span>
        {c.status === "claimable" ? (
          <Button variant="primary" icon="gift" disabled={busy} onClick={() => onOpen(c)}>
            {t("Open chest", "Sandığı aç")}
          </Button>
        ) : c.status === "claimed" ? (
          <span className="rw-chest-done">
            <Icon name="check" size={14} />
            {c.won ? `${t("Won", "Kazanıldı")} · ${rarity(c.won.rarity)}` : t("Opened", "Açıldı")}
          </span>
        ) : (
          <span className="rw-chest-left">
            {t(`${c.threshold - c.progress} min to go`, `${c.threshold - c.progress} dk kaldı`)}
          </span>
        )}
      </div>
    </article>
  );
}

/** Kick's unboxing, then its roulette sliding to the prize. */
function RevealOverlay({ reveal, onClose }: { reveal: Reveal; onClose: () => void }) {
  const [stage, setStage] = useState<"unbox" | "spin" | "won">("unbox");
  const strip = useRef<HTMLDivElement>(null);
  const items = reveal.roulette.length ? reveal.roulette : reveal.winner ? [reveal.winner] : [];
  // The strip repeats the roulette and stops on the winner in the last pass.
  const passes = 4;
  const winnerAt = Math.max(0, items.findIndex((p) => p.id === reveal.winner?.id));
  const stop = (passes - 1) * items.length + (winnerAt < 0 ? 0 : winnerAt);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  useEffect(() => {
    if (stage !== "spin" || !strip.current) return;
    const el = strip.current;
    const cell = 112;
    const offset = stop * cell - (el.parentElement!.clientWidth / 2 - cell / 2);
    requestAnimationFrame(() => {
      el.style.transform = `translateX(-${offset}px)`;
    });
    const id = window.setTimeout(() => setStage("won"), 4200);
    return () => window.clearTimeout(id);
  }, [stage, stop]);

  return createPortal(
    <div className="rw-reveal" role="dialog" aria-modal="true" aria-label={t("Reward", "Ödül")} onClick={stage === "won" ? onClose : undefined}>
      {stage === "unbox" && (
        <video className="rw-reveal-unbox" src={`${STATIC}/rewards/daily-rewards/unbox.webm`} autoPlay muted playsInline
          onEnded={() => setStage(items.length > 1 ? "spin" : "won")} onError={() => setStage(items.length > 1 ? "spin" : "won")} />
      )}
      {stage === "spin" && (
        <div className="rw-roulette">
          <div className="rw-roulette-strip" ref={strip}>
            {Array.from({ length: passes }, (_, p) => items.map((it, i) => (
              <span key={`${p}-${i}`} className="rw-roulette-item" data-rarity={it.rarity}>
                <Img src={it.thumbnail ?? it.card} />
              </span>
            )))}
          </div>
          <span className="rw-roulette-pin" />
        </div>
      )}
      {stage === "won" && reveal.winner && (
        <div className="rw-won" data-rarity={reveal.winner.rarity}>
          <Img src={reveal.winner.card ?? reveal.winner.thumbnail} />
          <strong>{rarity(reveal.winner.rarity)}</strong>
          <Button variant="primary" onClick={onClose}>{t("Nice", "Süper")}</Button>
        </div>
      )}
    </div>,
    document.body,
  );
}

function Challenges() {
  const { me, challenges } = useRewards();
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState<Reveal | null>(null);

  const open = async (c: Challenge) => {
    setBusy(true);
    try {
      setReveal(await api.claimChallenge(c.id));
    } catch (e) {
      handleSessionError(e, t("Couldn’t open the chest", "Sandık açılamadı"));
    } finally {
      setBusy(false);
      if (me) refreshAll(me.id);
    }
  };

  return (
    <Section title={t("Reward chests", "Ödül sandıkları")}>
      {challenges.error && !challenges.data ? (
        <ErrorState error={challenges.error} onRetry={challenges.reload} />
      ) : (
        <div className="rw-chests">
          {challenges.data
            ? challenges.data.map((c) => <ChallengeCard key={c.id} c={c} onOpen={open} busy={busy} />)
            : [0, 1, 2].map((i) => <Skel key={i} w="100%" h={150} r={14} />)}
        </div>
      )}
      {reveal && <RevealOverlay reveal={reveal} onClose={() => setReveal(null)} />}
    </Section>
  );
}

// ---------------------------------------------------------------- drops

function DropCard({ c, onClaim, busy }: { c: DropCampaign; onClaim: (c: DropCampaign, rewardId: string) => void; busy: string | null }) {
  return (
    <article className="rw-drop">
      <div className="rw-drop-head">
        <Img src={c.image} className="rw-drop-art" />
        <div>
          <h3>{c.name}</h3>
          <span className="rw-chest-meta">
            {c.category}
            {c.endsAt && ` · ${t("ends", "bitiş")} ${fmtDate(c.endsAt)}`}
            {c.minutes > 0 && ` · ${fmtSpan(c.minutes * 60_000)} ${t("watched", "izlendi")}`}
          </span>
        </div>
        <div className="rw-drop-actions">
          {c.connectUrl && !c.connected && (
            <Button icon="link" onClick={() => openExternal(c.connectUrl!)}>{t("Link account", "Hesabı bağla")}</Button>
          )}
          {c.categorySlug && (
            <Button icon="play" onClick={() => navigate({ name: "category", slug: c.categorySlug! })}>{t("Watch", "İzle")}</Button>
          )}
        </div>
      </div>
      <ol className="rw-drop-rewards">
        {c.rewards.map((r) => {
          const ready = r.progress >= 1 && !r.claimed;
          return (
            <li key={r.id} data-ready={ready ? "" : undefined} data-claimed={r.claimed ? "" : undefined}>
              <Img src={r.image} />
              <span className="rw-drop-name">{r.name}</span>
              <div className="rw-bar"><span style={{ width: `${Math.round(r.progress * 100)}%` }} /></div>
              <span className="rw-chest-meta tnum">
                {r.claimed ? t("Claimed", "Alındı") : `${Math.round(r.progress * 100)}% · ${fmtSpan(r.minutes * 60_000)}`}
              </span>
              {ready && (
                <Button variant="primary" disabled={busy === r.id} onClick={() => onClaim(c, r.id)}>{t("Claim", "Al")}</Button>
              )}
            </li>
          );
        })}
      </ol>
    </article>
  );
}

function Drops() {
  const { me, drops } = useRewards();
  const [busy, setBusy] = useState<string | null>(null);
  const claim = async (c: DropCampaign, rewardId: string) => {
    setBusy(rewardId);
    try {
      await api.claimDrop(c.id, rewardId);
      toast(t("Drop claimed", "Drop alındı"));
    } catch (e) {
      handleSessionError(e, t("Couldn’t claim the drop", "Drop alınamadı"));
    } finally {
      setBusy(null);
      if (me) refreshAll(me.id);
    }
  };
  if (drops.data && !drops.data.length) return null;
  return (
    <Section title={t("Drops", "Drops")}>
      {drops.error && !drops.data ? (
        <ErrorState error={drops.error} onRetry={drops.reload} />
      ) : (
        <div className="rw-drops">
          {drops.data ? drops.data.map((c) => <DropCard key={c.id} c={c} onClaim={claim} busy={busy} />) : <Skel w="100%" h={180} r={14} />}
        </div>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------- inventory

function Inventory() {
  const me = useMe()!;
  const inv = useQuery<InventoryItem[]>(`inventory:${me.id}`, api.inventory, 5 * 60_000);
  const fresh = inv.data?.filter((i) => i.new) ?? [];
  const seen = async () => {
    try {
      await api.markRewardsSeen(fresh.map((i) => i.id));
      invalidate(`inventory:${me.id}`);
    } catch (e) {
      handleSessionError(e, t("Couldn’t update rewards", "Ödüller güncellenemedi"));
    }
  };
  if (inv.data && !inv.data.length) return null;
  return (
    <Section
      title={t("Your collection", "Koleksiyonun")}
      right={fresh.length > 0 && <Button variant="quiet" icon="check" onClick={() => void seen()}>{t(`Mark ${fresh.length} as seen`, `${fresh.length} yeniyi görüldü yap`)}</Button>}
    >
      <div className="rw-inventory">
        {inv.data
          ? inv.data.map((i) => (
              <div key={i.id} className="rw-item" data-rarity={i.rarity ?? undefined} data-new={i.new ? "" : undefined}
                data-tip={i.source ?? undefined}>
                <Img src={i.thumbnail} />
                <span>{i.name}</span>
                {i.rarity && <small>{rarity(i.rarity)}</small>}
              </div>
            ))
          : Array.from({ length: 8 }, (_, i) => <Skel key={i} w="100%" h={120} r={12} />)}
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- page

export function Rewards() {
  const me = useMe();
  if (!me) {
    return (
      <Page>
        <EmptyState icon="gift" title={t("Rewards need your Kick account", "Ödüller için Kick hesabın gerekli")}
          body={t("Sign in to see your level, chests, streak and drops.", "Seviyeni, sandıklarını, serini ve drop'larını görmek için giriş yap.")}>
          <Button variant="primary" icon="login" onClick={() => void signIn()}>{t("Sign in", "Giriş yap")}</Button>
        </EmptyState>
      </Page>
    );
  }
  return (
    <Page>
      <header className="rw-head">
        <h1>{t("Rewards", "Ödüller")}</h1>
        <p>{t("Watching in RustyKick counts on Kick: level XP, chests, streak, drops and channel points.", "RustyKick'te izlemek Kick'te sayılır: seviye XP'si, sandıklar, seri, drop'lar ve kanal puanı.")}</p>
      </header>
      <div className="rw-hero">
        <LevelCard />
        <StreakCard />
      </div>
      <Challenges />
      <Drops />
      <Inventory />
    </Page>
  );
}
