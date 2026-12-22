import { useEffect, useState } from "react";
import { t } from "../lib/i18n";
import { fmtClock } from "../lib/format";
import { usePlayedMs, useWatch } from "../state/presence";
import { useXpSession } from "../state/xpSession";

function LocalClock() {
  const elapsed = usePlayedMs();
  return <span className="xp-local tnum">{t("Local", "Yerel")} {fmtClock(elapsed / 1000)}</span>;
}

export function XpMeter({ on, detailed = false }: { on: boolean; detailed?: boolean }) {
  const { playing, active } = useWatch();
  const { total, minutes, xp, watch } = useXpSession();
  if (!on) return <b>{detailed ? t("XP · No playback", "XP · Oynatılmıyor") : "XP"}</b>;
  const status = (state: string) => state === "error" ? t("check failed", "okunamadı")
    : state === "unavailable" ? t("unavailable", "veri yok") : t("unconfirmed", "doğrulanmadı");
  return (
    <>
      {detailed && <LocalClock />}
      {detailed && (!playing ? <span>{t("Stopped", "Durdu")}</span> : !active && <span>{t("Not connected", "Bağlı değil")}</span>)}
      <span className="xp-account tnum" data-xp={total ? "confirmed" : xp} data-tip={xpTip(total)}>
        {total ? <b className="xp-total" key={total}>Kick +{total} XP</b> : detailed ? `XP ${status(xp)}` : "XP —"}
      </span>
      {detailed && <span className="xp-watch tnum" data-watch={minutes ? "confirmed" : watch}
        data-tip={t("Daily or weekly watch minutes on your Kick account, not a per-stream total. Local time measures playback only.",
          "Kick hesabının günlük veya haftalık izleme görevindeki artış. Yayına özel değildir. Yerel süre yalnızca oynatmayı ölçer.")}>
        {minutes ? <b>{t(`Kick challenge +${minutes} min`, `Kick görevi +${minutes} dk`)}</b>
          : t(`Watch time ${status(watch)}`, `İzleme süresi ${status(watch)}`)}
      </span>}
    </>
  );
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
    ? t(`Kick account XP increased by ${total} during playback. Kick does not identify the source.`, `Oynatma sırasında Kick hesabında +${total} XP görüldü. Kick kaynağı belirtmiyor.`)
    : t("No XP increase confirmed on your Kick account. Click your level to check again.", "Kick hesabında henüz XP artışı doğrulanmadı. Yeniden kontrol için seviyene tıkla.");
