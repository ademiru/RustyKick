import { useEffect } from "react";
import { api } from "../api/commands";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useMe } from "../state/auth";
import { useWatch } from "../state/presence";
import { refreshProgress, useXpSession } from "../state/xpSession";
import { recordXp } from "../state/xpHistory";
import { Img } from "../ui/common";
import { Icon } from "../ui/Icon";

export function AccountLevel() {
  const me = useMe();
  const { playing, from } = useWatch();
  const { total, minutes } = useXpSession();
  const viewer = me?.id;
  const { data, reload, loading, error } = useQuery(me ? `level:${me.id}` : null, api.viewerLevel, 60_000);
  useEffect(() => {
    if (viewer != null && data) recordXp(viewer, data.level, data.progressXp, data.xpToNextLevel);
  }, [viewer, data]);
  if (!me || (!data && !error)) return null;
  const xp = data?.progressXp;
  const left = data?.xpToNextLevel;
  const percent = xp != null && left != null && xp + left > 0 ? Math.floor(100 * xp / (xp + left)) : null;
  const label = t("Kick level", "Kick seviyesi");
  const tip = error ? t("Level unavailable. Retry", "Seviye alınamadı. Tekrar dene") :
    `${label} ${data?.level}${percent == null ? "" : ` · ${percent}% · ${left} ${t("XP to go", "XP kaldı")}`}` +
    (playing ? ` · ${t(`Watching ${from}`, `İzlenen: ${from}`)}` : "") +
    (total ? ` · +${total} XP` : "") +
    (minutes ? ` · ${t(`Challenge +${minutes} min`, `Görev +${minutes} dk`)}` : "") + ` · ${t("Refresh", "Yenile")}`;
  return (
    <button type="button" className="kick-level" aria-label={tip} data-tip={tip} data-confirmed={total > 0 ? "" : undefined}
      onClick={playing ? refreshProgress : reload} disabled={loading}>
      {data?.badge ? <Img src={data.badge} /> : <Icon name={error ? "refresh" : "stats"} />}
      <span>{t("LVL", "SVY")} {data?.level ?? "—"}
        {percent != null && <progress max="100" value={percent} />}
      </span>
    </button>
  );
}
