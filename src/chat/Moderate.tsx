import { useEffect, useState } from "react";
import { api } from "../api/commands";
import type { ChannelUser, Me } from "../api/types";
import { t } from "../lib/i18n";
import { fetchQuery } from "../lib/query";
import { handleSessionError } from "../state/auth";
import { toast } from "../state/toasts";
import { Button } from "../ui/common";
import "./moderate.css";

type Action = Parameters<typeof api.moderate>[2];
type Props = {
  slug: string;
  me: Me;
  target: ChannelUser;
  onApplied: (banned: boolean) => void;
};

export function Moderate({ slug, me, target, onApplied }: Props) {
  const [access, setAccess] = useState<"checking" | "allowed" | "denied" | "error">("checking");
  const [action, setAction] = useState<Action | null>(null);

  // Share an in-flight lookup, but never grant controls from a cached role or a chat badge.
  useEffect(() => {
    if (access !== "checking") return;
    let active = true;
    fetchQuery(`chat-role:${slug}:${me.id}`, () => api.channelUser(slug, me.username)).then(
      (actor) => {
        if (active) setAccess(actor.id === me.id && (actor.owner || actor.moderator) ? "allowed" : "denied");
      },
      () => { if (active) setAccess("error"); },
    );
    return () => { active = false; };
  }, [access, slug, me.id, me.username]);

  if (access === "error") return (
    <div className="field-hint" role="status">
      {t("Couldn't check chat permissions.", "Sohbet yetkileri alınamadı.")}{" "}
      <button type="button" className="link" onClick={() => setAccess("checking")}>{t("Retry", "Tekrar dene")}</button>
    </div>
  );
  if (access !== "allowed") return null;

  return (
    <section className="moderate" aria-label={t("Moderation", "Moderasyon")}>
      {action && target.banned === (action === "unban") ? (
        <Confirm
          slug={slug}
          username={target.username}
          action={action}
          cancel={() => setAction(null)}
          onApplied={(banned) => {
            setAction(null);
            onApplied(banned);
          }}
        />
      ) : (
        <>
          <span className="field-hint">{t("Moderation", "Moderasyon")} · #{slug}</span>
          <div className="moderate-row">
            {target.banned ? (
              <Button data-action="unban" icon="check" onClick={() => setAction("unban")}>
                {t("Lift ban or timeout", "Yasağı veya susturmayı kaldır")}
              </Button>
            ) : (
              <>
                <Button data-action="timeout" icon="clock" onClick={() => setAction("timeout")}>{t("Timeout", "Sustur")}</Button>
                <Button data-action="ban" icon="x" onClick={() => setAction("ban")}>{t("Ban", "Yasakla")}</Button>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function Confirm({ slug, username, action, cancel, onApplied }: {
  slug: string;
  username: string;
  action: Action;
  cancel: () => void;
  onApplied: Props["onApplied"];
}) {
  const [duration, setDuration] = useState("10");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const minutes = Number(duration);
  const invalid = action === "timeout" && (!/^\d+$/.test(duration) || minutes < 1 || minutes > 10080);
  const prompt = action === "ban"
    ? t(`Permanently ban @${username} from #${slug}?`, `#${slug} kanalında @${username} kalıcı olarak yasaklansın mı?`)
    : action === "unban"
    ? t(`Lift the ban or timeout for @${username} in #${slug}?`, `#${slug} kanalında @${username} için yasak veya susturma kaldırılsın mı?`)
    : t(`Time out @${username} in #${slug}?`, `#${slug} kanalında @${username} susturulsun mu?`);

  async function apply() {
    if (busy || invalid) return;
    setBusy(true);
    try {
      await api.moderate(slug, username, action, action === "timeout" ? minutes : null, reason.trim() || null);
    } catch (e) {
      setBusy(false);
      handleSessionError(e, t("Moderation failed", "Moderasyon işlemi başarısız"));
      return;
    }
    onApplied(action !== "unban");
    toast(action === "ban" ? t(`@${username} banned in #${slug}`, `#${slug} · @${username} yasaklandı`)
      : action === "unban" ? t(`Restriction lifted for @${username} in #${slug}`, `#${slug} · @${username} için kısıtlama kaldırıldı`)
      : t(`@${username} timed out for ${minutes} min in #${slug}`, `#${slug} · @${username} ${minutes} dk susturuldu`));
  }

  return (
    <div className="moderate-confirm" data-action={action} aria-busy={busy}>
      <p>{prompt}</p>
      {action === "timeout" && (
        <>
          <div className="moderate-row tnum">
            {[1, 5, 10, 60].map((n) => (
              <Button key={n} disabled={busy} aria-pressed={minutes === n} onClick={() => setDuration(String(n))}>{n}</Button>
            ))}
            <label className="moderate-duration">
              <input name="minutes" inputMode="numeric" value={duration} disabled={busy} aria-invalid={invalid}
                aria-label={t("Timeout in minutes", "Susturma süresi (dakika)")}
                onChange={(e) => setDuration(e.target.value)} />
              {t("min", "dk")}
            </label>
          </div>
          {invalid && <p role="alert">{t("Enter 1–10080 whole minutes.", "1–10080 arasında tam dakika gir.")}</p>}
        </>
      )}
      {action !== "unban" && (
        <input name="reason" className="moderate-reason" disabled={busy} maxLength={255} autoComplete="off"
          aria-label={t("Reason", "Gerekçe")} placeholder={t("Reason (optional)", "Gerekçe (isteğe bağlı)")}
          value={reason} onChange={(e) => setReason(e.target.value)} />
      )}
      <div className="moderate-row">
        <Button data-action="cancel" disabled={busy} onClick={cancel}>{t("Cancel", "Vazgeç")}</Button>
        <Button data-action="confirm" variant="primary" disabled={busy || invalid} onClick={apply}>
          {busy ? t("Applying…", "Uygulanıyor…") : t("Confirm", "Onayla")}
        </Button>
      </div>
    </div>
  );
}
