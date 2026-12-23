import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/commands";
import { fmtInt, fmtSpan } from "../../lib/format";
import { t } from "../../lib/i18n";
import { useQuery } from "../../lib/query";
import { useMe } from "../../state/auth";
import { useWatch } from "../../state/presence";
import { navigate } from "../../state/router";
import { recordXp, useXpStats } from "../../state/xpHistory";
import { refreshProgress, useXpSession } from "../../state/xpSession";
import { Button, IconButton, Img } from "../../ui/common";
import { Icon } from "../../ui/Icon";
import { Popover } from "../../ui/Popover";

const useLevel = (id: number | undefined) => useQuery(id ? `level:${id}` : null, api.viewerLevel, 60_000);

/** The level's own badge inside the way to the next one. */
function BadgeRing({ badge, share, failed }: { badge: string | null | undefined; share: number | null; failed: boolean }) {
  return (
    <span className="lvl-ring">
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="16" />
        {share !== null && <circle cx="18" cy="18" r="16" pathLength={100} strokeDasharray={`${Math.max(1, share * 100)} 100`} />}
      </svg>
      {badge ? <Img src={badge} /> : <Icon name={failed ? "refresh" : "stats"} size={16} />}
    </span>
  );
}

function Panel({ anchor, onClose, viewer }: { anchor: HTMLElement; onClose: () => void; viewer: number }) {
  const level = useLevel(viewer);
  const stats = useXpStats();
  const challenges = useQuery(`challenges:${viewer}`, api.challenges, 2 * 60_000);
  const streak = useQuery(`streak:${viewer}`, api.streak, 5 * 60_000);
  const { playing, from } = useWatch();
  const { total } = useXpSession();
  const xp = level.data?.progressXp ?? null;
  const left = level.data?.xpToNextLevel ?? null;
  const share = xp !== null && left !== null && xp + left > 0 ? xp / (xp + left) : null;
  const chests = (challenges.data ?? []).filter((c) => c.threshold > 0);
  const label = t("Kick level", "Kick seviyesi");
  /** Kick can run two chests of a kind at once; then only its own name tells them apart. */
  const chestName = (c: (typeof chests)[number]) => {
    const kind = c.recurrence === "daily" ? t("Daily chest", "Günlük sandık") : c.recurrence === "weekly" ? t("Weekly chest", "Haftalık sandık") : null;
    return kind && chests.filter((o) => o.recurrence === c.recurrence).length === 1 ? kind : c.name;
  };
  return (
    <Popover anchor={anchor} onClose={onClose} side="bottom" align="end" className="lvl-panel" label={label}>
      <header>
        <BadgeRing badge={level.data?.badge} share={share} failed={!!level.error} />
        <div>
          <h2 className="tnum">{t(`Level ${level.data?.level ?? "—"}`, `Seviye ${level.data?.level ?? "—"}`)}</h2>
          <p className="tnum">{left !== null
            ? <>{t(`${fmtInt(left)} XP to go`, `${fmtInt(left)} XP kaldı`)}{stats.etaHours != null && ` · ≈ ${fmtSpan(stats.etaHours * 3_600_000)}`}</>
            : level.error ? t("Kick didn't answer", "Kick yanıt vermedi") : t("Kick shows no XP counter", "Kick XP sayacı göstermiyor")}</p>
        </div>
        <IconButton variant="glyph" icon="refresh" tip={t("Read again from Kick", "Kick'ten yeniden oku")} disabled={level.loading} onClick={playing ? refreshProgress : level.reload} />
      </header>
      <dl>
        <div><dt>{t("Today", "Bugün")}</dt><dd className="tnum">+{fmtInt(stats.today)} XP</dd></div>
        <div><dt>{t("This stream", "Bu yayın")}</dt><dd className="tnum">{playing || total ? `+${fmtInt(total)} XP` : "—"}</dd></div>
        <div><dt>{t("Streak", "Seri")}</dt><dd className="tnum">{streak.data ? t(`${streak.data.days} days`, `${streak.data.days} gün`) : "—"}</dd></div>
      </dl>
      {chests.length > 0 && (
        <ul>
          {chests.map((c) => {
            const done = c.status !== "in_progress";
            return (
              <li key={`${c.id}:${c.endsAt}`} data-done={done ? "" : undefined}>
                <Icon name={c.status === "claimed" ? "check" : "gift"} size={16} />
                <b>{chestName(c)}</b>
                <span className="tnum">{c.status === "claimed" ? t("Opened", "Açıldı") : c.status === "claimable" ? t("Ready", "Hazır") : `${Math.min(c.progress, c.threshold)}/${c.threshold} ${t("min", "dk")}`}</span>
                {!done && <progress max={c.threshold} value={c.progress} />}
              </li>
            );
          })}
        </ul>
      )}
      <footer>
        <span data-on={playing ? "" : undefined}>{playing ? t(`Watching ${from}`, `${from} izleniyor`) : t("Watch a live stream to earn XP", "XP için canlı yayın izle")}</span>
        <Button variant="secondary" onClick={() => { onClose(); navigate({ name: "rewards" }); }}>{t("Rewards", "Ödüller")}</Button>
      </footer>
    </Popover>
  );
}

export function LevelButton() {
  const viewer = useMe()?.id;
  const { data, error } = useLevel(viewer);
  const { playing } = useWatch();
  const { total } = useXpSession();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  useEffect(() => {
    if (viewer != null && data) recordXp(viewer, data.level, data.progressXp, data.xpToNextLevel);
  }, [viewer, data]);
  if (viewer == null || (!data && !error)) return null;
  const xp = data?.progressXp ?? null;
  const left = data?.xpToNextLevel ?? null;
  const earned = playing && total > 0;
  const state = earned ? `+${fmtInt(total)} XP` : left !== null ? t(`${fmtInt(left)} XP left`, `${fmtInt(left)} XP kaldı`) : t("Kick level", "Kick seviyesi");
  const name = t(`Level ${data?.level ?? "—"}`, `Seviye ${data?.level ?? "—"}`);
  return (
    <>
      <button type="button" className="lvl" aria-haspopup="dialog" aria-expanded={!!anchor} aria-label={`${name} · ${state}`}
        data-tip={`${name} · ${state}`} data-tip-side="bottom" onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        <BadgeRing badge={data?.badge} share={xp !== null && left !== null && xp + left > 0 ? xp / (xp + left) : null} failed={!!error} />
        <span className="lvl-text tnum"><b>{name}</b><span data-on={earned ? "" : undefined}>{state}</span></span>
      </button>
      {anchor && <Panel anchor={anchor} onClose={close} viewer={viewer} />}
    </>
  );
}
