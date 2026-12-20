import { useEffect } from "react";
import { api } from "../api/commands";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useMe } from "../state/auth";
import { useEarningFrom, usePresence } from "../state/presence";
import { recordXp } from "../state/xpHistory";
import { Img } from "../ui/common";
import { Icon } from "../ui/Icon";

export function AccountLevel() {
  const me = useMe();
  const earning = usePresence();
  const from = useEarningFrom();
  const { data, reload, loading, error } = useQuery(me ? `level:${me.id}` : null, api.viewerLevel, 60_000);
  // While watching earns, `xpSession` reads it again after every step.
  useEffect(() => {
    if (data) recordXp(data.level, data.progressXp, data.xpToNextLevel);
  }, [data]);
  if (!me || (!data && !error)) return null;
  const xp = data?.progressXp;
  const left = data?.xpToNextLevel;
  const percent = xp != null && left != null && xp + left > 0 ? Math.floor(100 * xp / (xp + left)) : null;
  const label = t("Kick level", "Kick seviyesi");
  const tip = error ? t("Level unavailable. Retry", "Seviye alınamadı. Tekrar dene") :
    `${label} ${data?.level}${percent == null ? "" : ` · ${percent}% · ${left} ${t("XP to go", "XP kaldı")}`}` +
    (earning ? ` · ${t(`Earning XP from ${from ?? ""}`, `XP kazanılan yayın: ${from ?? ""}`)}` : "") + ` · ${t("Refresh", "Yenile")}`;
  return (
    <button type="button" className="kick-level" aria-label={tip} data-tip={tip} data-earning={earning ? "" : undefined} onClick={reload} disabled={loading}>
      {data?.badge ? <Img src={data.badge} /> : <Icon name={error ? "refresh" : "stats"} />}
      <span>{t("LVL", "SVY")} {data?.level ?? "—"}
        {percent != null && <progress max="100" value={percent} />}
      </span>
    </button>
  );
}
