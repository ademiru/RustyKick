import { useEffect, useState } from "react";
import { api } from "../api/commands";
import type { Challenge } from "../api/types";
import { t } from "../lib/i18n";
import { fmtClock } from "../lib/format";
import { useQuery } from "../lib/query";
import { useMe } from "../state/auth";
import { REPORT_MS, usePlayedMs, useWatch } from "../state/presence";
import { useXpSession } from "../state/xpSession";
import { useNow } from "../ui/common";
import { Icon } from "../ui/Icon";

/** Fills once per report: when it is full, Kick is told and the XP is read back. */
function Ring({ value }: { value: number }) {
  return (
    <svg className="xp-ring" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="8" />
      <circle cx="10" cy="10" r="8" pathLength={100} strokeDasharray={`${Math.round(value * 100)} 100`} />
    </svg>
  );
}

function Retry({ at }: { at: number }) {
  const left = Math.ceil((at - useNow(1000)) / 1000);
  return <span className="xp-state">{left > 0
    ? t(`Reconnecting to Kick in ${left} s`, `Kick'e ${left} sn sonra yeniden bağlanılıyor`)
    : t("Reconnecting to Kick", "Kick'e yeniden bağlanılıyor")}</span>;
}

/** The chest that fills next, as Kick counts it. */
function NextChest() {
  const id = useMe()?.id;
  const { data } = useQuery<Challenge[]>(id ? `challenges:${id}` : null, api.challenges, 2 * 60_000);
  const regular = data?.filter((c) => c.threshold > 0 && (c.recurrence === "daily" || c.recurrence === "weekly")) ?? [];
  if (!regular.length) return null;
  const next = regular.filter((c) => c.status === "in_progress").sort((a, b) => a.threshold - a.progress - (b.threshold - b.progress))[0];
  if (!next) {
    return (
      <span className="xp-chest" data-tip={t("The daily and weekly chests are full. New ones start when Kick resets them.", "Günlük ve haftalık sandıklar doldu. Kick sıfırlayınca yenileri başlar.")}>
        <Icon name="check" size={14} />{t("Chests complete", "Sandıklar tamam")}
      </span>
    );
  }
  const name = next.recurrence === "daily" ? t("Daily chest", "Günlük sandık") : t("Weekly chest", "Haftalık sandık");
  return (
    <span className="xp-chest tnum" data-tip={t(`${next.threshold - next.progress} more minutes to fill it, as counted by Kick`, `Kick'in sayımına göre dolmasına ${next.threshold - next.progress} dk kaldı`)}>
      <Icon name="gift" size={14} />{name} <b>{next.progress}/{next.threshold} {t("min", "dk")}</b>
    </span>
  );
}

function Progress() {
  const { active, reports, reportedAt, playing, retryAt } = useWatch();
  const { total, unavailable, barren } = useXpSession();
  const played = usePlayedMs();
  const since = reports ? Math.min(REPORT_MS, played - reportedAt) : 0;
  const left = REPORT_MS - since;
  return (
    <>
      <span className="xp-earned">
        <Ring value={active ? since / REPORT_MS : 0} />
        {total > 0 && <b className="xp-total" key={total} data-tip={xpTip(total)}>+{total} XP</b>}
        <XpFlash on={playing} />
      </span>
      {!playing ? <span className="xp-state">{t("Paused", "Duraklatıldı")}</span>
        : retryAt ? <Retry at={retryAt} />
        : !active ? <span className="xp-state">{t("Connecting to Kick", "Kick'e bağlanılıyor")}</span>
        : unavailable ? <span className="xp-state">{t("Kick shows no XP counter", "Kick XP sayacı göstermiyor")}</span>
        : barren ? <span className="xp-state" data-warn="">{t("Kick is adding no XP right now", "Kick şu an XP eklemiyor")}</span>
        : left > 0 ? <span className="xp-state">{total ? t("Next XP", "Sonraki XP") : t("First XP", "İlk XP")} <b>{fmtClock(Math.ceil(left / 1000))}</b></span>
        : <span className="xp-state">{t("Checking XP", "XP kontrol ediliyor")}</span>}
      <span className="xp-local" data-tip={t("Time played on this stream", "Bu yayında oynatılan süre")}>{t("Watched", "İzlendi")} <b>{fmtClock(played / 1000)}</b></span>
      <NextChest />
    </>
  );
}

export function XpMeter({ on, detailed = false }: { on: boolean; detailed?: boolean }) {
  const { total } = useXpSession();
  if (detailed) return on ? <Progress /> : <span className="xp-state">{t("Play the stream to earn XP", "XP için yayını oynat")}</span>;
  return on && total ? <b className="xp-total tnum" key={total}>+{total} XP</b> : <b>XP</b>;
}

/** Covers its parent for a moment when XP lands on the account. */
export function XpFlash({ on }: { on: boolean }) {
  const { last } = useXpSession();
  const [shown, setShown] = useState(last?.at);
  useEffect(() => {
    if (!last || last.at === shown) return;
    const id = window.setTimeout(() => setShown(last.at), 2400);
    return () => window.clearTimeout(id);
  }, [last, shown]);
  if (!on || !last || last.at === shown) return null;
  return (
    <span key={last.at} className="xp-flash tnum" role="status">
      {last.level ? t(`Level ${last.level}!`, `Seviye ${last.level}!`) : `+${last.amount} XP`}
    </span>
  );
}

export const xpTip = (total: number) =>
  total
    ? t(`Your Kick account gained ${total} XP while this stream played`, `Bu yayın oynarken Kick hesabına ${total} XP eklendi`)
    : t("Kick adds XP about every two minutes of watching", "Kick yaklaşık her iki dakikada bir XP ekler");
