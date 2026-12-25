import { useEffect, useRef, useState } from "react";
import { api } from "../api/commands";
import type { Challenge, DropCampaign, InventoryItem, Prize, Streak } from "../api/types";
import { fmtClock, fmtDate, fmtInt, fmtSpan } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { invalidate, useQuery } from "../lib/query";
import { openExternal } from "../state/actions";
import { handleSessionError, signIn, useMe } from "../state/auth";
import { refreshRewards, reveals } from "../state/chests";
import { usePlayedMs, useWatch } from "../state/presence";
import { useRewards } from "../state/rewards";
import { useWatched } from "../state/watchTime";
import { OpenChest } from "../shell/OpenChest";
import { chestKey, type ChestResult } from "../state/chestHistory";
import { prefs, usePref } from "../state/prefs";
import { navigate } from "../state/router";
import { toast } from "../state/toasts";
import { useXpStats } from "../state/xpHistory";
import { Button, EmptyState, ErrorState, Img, PageHeader, Section, Skel, useNow } from "../ui/common";
import { Switch } from "../ui/form";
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
export const rarity = (r: string | null | undefined) => (r && RARITY[r]?.()) ?? r ?? "";

/** Kick names few prizes; the kind says more than an id would. */
export function prizeLabel(p: Prize) {
  if (p.name) return p.name;
  const kind = p.kind ?? (/\/emotes?\//.test(p.thumbnail ?? "") ? "emote" : null);
  return kind === "emote" ? t("Emote", "Emote") : kind === "badge" ? t("Badge", "Rozet") : t("Reward", "Ödül");
}

const recorded = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
// ---------------------------------------------------------------- level

/** A chart of one or two bars says less than the numbers above it. */
const CHART_HOURS = 3;

function Level() {
  const me = useMe()!;
  const level = useQuery(`level:${me.id}`, api.viewerLevel, 60_000);
  const stats = useXpStats();
  const d = level.data;
  const xp = d?.progressXp ?? 0;
  const left = d?.xpToNextLevel ?? 0;
  const pct = xp + left > 0 ? (100 * xp) / (xp + left) : 0;
  const peak = Math.max(4, ...stats.hours);
  return (
    <section className="rw-level">
      <div className="rw-level-top">
        {d?.badge ? <Img src={d.badge} className="rw-level-badge" /> : <Skel w={52} h={52} r={12} />}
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
      {stats.hours.filter((v) => v > 0).length >= CHART_HOURS && (
        <div className="rw-chart" aria-label={t("XP per hour, last 24 hours", "Son 24 saatte saatlik XP")}>
          {stats.hours.map((v, i) => (
            <span key={i} style={{ height: `${Math.max(2, (100 * v) / peak)}%` }} data-on={v > 0 ? "" : undefined}
              data-tip={`${v} XP · ${t(`${23 - i} h ago`, `${23 - i} sa önce`)}`} />
          ))}
        </div>
      )}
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

function StreakWeek() {
  const me = useMe()!;
  const streak = useQuery(`streak:${me.id}`, api.streak, 5 * 60_000);
  const s = streak.data;
  return (
    <section className="rw-streak">
      <div className="rw-streak-top">
        <video className="rw-streak-art" src={`${STATIC}/rewards/streaks-battery.webm`} autoPlay loop muted playsInline aria-hidden="true" />
        <div>
          <span className="rw-kicker">{t("Watch streak", "İzleme serisi")}</span>
          <strong className="rw-level-num tnum">{s ? s.days : "—"}<small>{t(" days", " gün")}</small></strong>
        </div>
      </div>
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

// ---------------------------------------------------------------- watch time

const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
const TOP_CHANNELS = 4;

/** Is this very minute being counted, in one line. */
function WatchingNow() {
  const { playing, active, from } = useWatch();
  const played = usePlayedMs();
  if (!from) return (
    <p className="rw-watching"><span>{t("Nothing is playing. Chests fill while a live stream plays.", "Şu an yayın oynamıyor. Sandıklar canlı yayın oynarken dolar.")}</span>
      <Button icon="play" onClick={() => navigate({ name: "home" })}>{t("Find a stream", "Yayın bul")}</Button></p>
  );
  return (
    <p className="rw-watching" data-on={playing && active ? "" : undefined}>
      <span><b>{from}</b> · {!playing ? t("paused, not counted", "duraklatıldı, sayılmıyor") : active ? t("reported to Kick", "Kick'e bildiriliyor") : t("connecting to Kick", "Kick'e bağlanılıyor")}</span>
      <span className="tnum">{fmtClock(played / 1000)}</span>
    </p>
  );
}

function WatchCard() {
  const { days, today, week, before, channels } = useWatched();
  const top = channels.filter((c) => c.ms >= 60_000).slice(0, TOP_CHANNELS);
  const peak = Math.max(30 * 60_000, ...days.map((d) => d.ms));
  return (
    <section className="rw-card rw-watch">
      <div className="rw-watch-days">
        <h2>{t("Watch time", "İzleme süresi")}</h2>
        <dl>
          <div><dt>{t("Today", "Bugün")}</dt><dd className="tnum">{fmtSpan(today)}</dd></div>
          <div><dt>{t("Last 7 days", "Son 7 gün")}</dt><dd className="tnum">{fmtSpan(week)}</dd></div>
          {before > 0 && <div><dt>{t("7 days before", "Önceki 7 gün")}</dt><dd className="tnum">{fmtSpan(before)}</dd></div>}
        </dl>
        {days.filter((d) => d.ms > 0).length > 1 && <ol>
          {days.map(({ day, ms }, i) => (
            <li key={day} data-today={i === 6 ? "" : undefined} data-tip={fmtSpan(ms)}>
              <span><i style={{ height: `${ms ? Math.max(3, (100 * ms) / peak) : 0}%` }} /></span>
              {i === 6 ? t("Today", "Bugün") : weekday.format(new Date(`${day}T12:00`))}
            </li>
          ))}
        </ol>}
      </div>
      <div className="rw-watch-side">
        <WatchingNow />
        {top.length > 0 && (
          <>
            <h3>{t("Most watched this week", "Bu hafta en çok izlediğin")}</h3>
            <ul>
              {top.map((c) => (
                <li key={c.slug}><button type="button" onClick={() => navigate({ name: "channel", slug: c.slug })}><b>{c.name}</b><span className="tnum">{fmtSpan(c.ms)}</span></button></li>
              ))}
            </ul>
          </>
        )}
        <p className="rw-note">{t("Counted by KickFlex on this device, only while the video really plays. Kick's own count is on each chest.", "KickFlex bu cihazda, yalnızca görüntü gerçekten oynarken sayar. Kick'in kendi sayımı sandıkların üzerindedir.")}</p>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- challenges

function Countdown({ to }: { to: string }) {
  const now = useNow(60_000);
  const ms = Date.parse(to) - now;
  return <>{ms > 0 ? t(`resets in ${fmtSpan(ms)}`, `${fmtSpan(ms)} sonra yenilenir`) : t("resetting", "yenileniyor")}</>;
}

function ChallengeCard({ c, result, viewer }: { c: Challenge; result?: ChestResult; viewer: number }) {
  const status = result ? "claimed" : c.status;
  const won = result?.winner ?? c.won;
  const pct = c.threshold ? Math.min(100, (100 * c.progress) / c.threshold) : 0;
  return (
    <article className="rw-chest" data-status={status} data-featured={c.featured ? "" : undefined}>
      <div className="rw-chest-art">
        {status === "claimed" ? (
          <Img src={won?.card ?? won?.thumbnail ?? null} fallback={<Icon name="check" size={32} />} />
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
        {status === "claimable" ? (
          <OpenChest chest={c} viewer={viewer} label={t("Open chest", "Sandığı aç")} />
        ) : status === "claimed" ? (
          <span className="rw-chest-done" data-rarity={won?.rarity ?? undefined}>
            <Icon name="check" size={14} />
            {won ? [prizeLabel(won), rarity(won.rarity)].filter(Boolean).join(" · ") : t("Opened · Result unavailable", "Açıldı · Sonuç bilinmiyor")}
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

function ChestHistory({ history, reload }: { history: ChestResult[]; reload: () => void }) {
  const [all, setAll] = useState(false);
  const section = useRef<HTMLElement>(null);
  const focusHistory = useStore(reveals, (s) => s.focusHistory);
  useEffect(() => {
    if (!focusHistory) return;
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: "center" });
    reveals.set({ focusHistory: false });
  }, [focusHistory]);
  return (
    <section className="rw-history" tabIndex={-1} ref={section}>
      <header>
        <h3>{t("Chest history", "Sandık geçmişi")}</h3>
        {history.some((r) => !r.winner) && <Button variant="quiet" onClick={reload}>{t("Check results", "Sonuçları kontrol et")}</Button>}
      </header>
      {history.length ? (
        <ol>
          {(all ? history : history.slice(0, 4)).map(({ key, chest, winner, at }) => (
            <li key={key} data-result={winner ? "won" : "unknown"} data-rarity={winner?.rarity ?? undefined}>
              <Img src={winner?.thumbnail ?? winner?.card ?? null} fallback={<Icon name={winner ? "gift" : "clock"} size={22} />} />
              <div>
                <strong>{winner ? prizeLabel(winner) : t("Kick hasn’t reported the prize", "Kick ödülü bildirmedi")}</strong>
                <small>{chest || t("Chest", "Sandık")} · {recorded.format(at)}</small>
              </div>
              {winner?.rarity && <b>{rarity(winner.rarity)}</b>}
            </li>
          ))}
        </ol>
      ) : <p className="rw-note">{t("Chests opened on this device will appear here.", "Bu cihazda açtığın sandıklar burada görünür.")}</p>}
      {history.length > 4 && <Button variant="quiet" onClick={() => setAll(!all)}>
        {all ? t("Show less", "Daha az göster") : t(`Show all (${history.length})`, `Tümünü göster (${history.length})`)}
      </Button>}
    </section>
  );
}

function Challenges() {
  const { me, challenges, history } = useRewards();
  const auto = usePref("autoChests");
  const autoLabel = t("Open chests automatically", "Sandıkları kendiliğinden aç");

  return (
    <Section title={t("Reward chests", "Ödül sandıkları")} right={
      <label className="rw-auto">
        {autoLabel}
        <Switch on={auto} label={autoLabel} onChange={(autoChests) => prefs.set({ autoChests })} />
      </label>
    }>
      {challenges.error && !challenges.data ? (
        <ErrorState error={challenges.error} onRetry={challenges.reload} />
      ) : (
        <div className="rw-chests">
          {challenges.data
            ? challenges.data.map((c) => {
                const key = chestKey(c);
                return <ChallengeCard key={key} c={c} result={history.find((r) => r.key === key)} viewer={me!.id} />;
              })
            : [0, 1, 2].map((i) => <Skel key={i} w="100%" h={150} r={14} />)}
        </div>
      )}
      <ChestHistory history={history} reload={challenges.reload} />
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
                {r.claimed ? t("Claimed", "Alındı") : `${fmtSpan(r.progress * r.minutes * 60_000)} / ${fmtSpan(r.minutes * 60_000)}`}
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
      if (me) refreshRewards(me.id);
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
      <PageHeader title={t("Rewards", "Ödüller")} meta={[t("Kick may update levels, chests and drops at different times", "Kick seviye, sandık ve drop'ları farklı zamanlarda güncelleyebilir")]} />
      <div className="rw-card rw-summary">
        <Level />
        <StreakWeek />
      </div>
      <Challenges key={me.id} />
      <WatchCard />
      <Drops />
      <Inventory />
    </Page>
  );
}
