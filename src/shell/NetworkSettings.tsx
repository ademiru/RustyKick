import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { t } from "../lib/i18n";
import { updateQueryData, useQuery } from "../lib/query";
import { player, togglePlay, usePlayer } from "../state/player";
import { toast, toastError } from "../state/toasts";
import { Button } from "../ui/common";
import { Field, Group, Switch } from "../ui/form";
import { panels } from "./panels";

const verdicts = {
  ok: t("System DNS reached all tested servers. Check playback quality or retry.", "Sistem DNS’i test edilen sunuculara ulaştı. Kaliteyi kontrol et veya yeniden dene."),
  dns: t("Only secure DNS reached all tested servers.", "Tüm sunuculara yalnızca güvenli DNS ile ulaşılabildi."),
  blocked: t("Neither method reached every server. Check your network or try again later.", "İki yöntem de tüm sunuculara ulaşamadı. Ağını kontrol et veya daha sonra dene."),
  offline: t("Neither resolver returned addresses. Check your internet connection.", "İki yöntem de adres bulamadı. İnternet bağlantını kontrol et."),
};
type Probe = { reachable: boolean; addresses: string[] };
type Report = { verdict: keyof typeof verdicts; hosts: { host: string; system: Probe; secure: Probe }[] };
const status = (p: Probe) => p.reachable ? t("Connected", "Bağlandı") : p.addresses.length ? t("Unreachable", "Erişilemiyor") : t("No address", "Adres yok");
const label = t("Secure DNS", "Güvenli DNS");

let lastWarning = -Infinity;
function warn() {
  if (performance.now() - lastWarning < 60000) return;
  lastWarning = performance.now();
  toast(t("Trouble connecting to Kick?", "Kick bağlantısında sorun mu var?"), {
    label: t("Check connection", "Bağlantıyı kontrol et"),
    run: () => panels.set({ open: { type: "settings", tab: "app", anchor: new DOMRect(innerWidth - 14, 52, 0, 0) } }),
  }, 12000);
}

/** No third-party DNS requests until the viewer explicitly opts in or runs the test. */
export function useNetworkWarnings() {
  const waiting = usePlayer(s => s.source?.kind === "live" && s.intent && (s.phase === "loading" || s.phase === "waiting") ? s.source : null);
  useEffect(() => {
    const off = listen("network:trouble", warn, { target: "main" });
    return () => { void off.then(fn => fn()); };
  }, []);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(warn, 12000);
    return () => window.clearTimeout(timer);
  }, [waiting]);
}

export function NetworkSettings() {
  const dns = useQuery<boolean>("network:dns", () => invoke<boolean>("network_status"), 0);
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const check = async () => {
    setBusy(true);
    setFailed(false);
    setReport(undefined);
    try { setReport(await invoke<Report>("network_check")); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  };
  const change = async (enabled: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      await invoke("network_dns", { enabled });
      updateQueryData<boolean>("network:dns", () => enabled);
      const s = player.get();
      if (s.source?.kind === "live" && s.phase === "error") togglePlay();
      toast(t("DNS preference saved for new connections.", "DNS tercihi yeni bağlantılar için kaydedildi."));
    } catch (e) { toastError(e, t("Couldn't save DNS setting", "DNS ayarı kaydedilemedi")); }
    finally { setBusy(false); }
  };
  return <Group title={t("Connection", "Bağlantı")}>
    <Field label={label} hint={t("KickFlex only. Checks and secure lookups use Cloudflare, then Google. If both fail, lookups use system DNS.", "Yalnızca KickFlex. Test ve güvenli sorgular önce Cloudflare, sonra Google kullanır. İkisi de yanıt vermezse sistem DNS’ine dönülür.")}>
      {dns.data != null && <Switch label={label} on={dns.data} onChange={change} />}
    </Field>
    <Field label={t("Kick and video servers", "Kick ve video sunucuları")}>
      <Button disabled={busy} onClick={check}>{busy ? t("Please wait…", "Bekle…") : t("Test connection", "Bağlantıyı test et")}</Button>
    </Field>
    {failed && <p role="alert" className="field-hint">{t("Check failed or timed out.", "Test başarısız oldu veya zaman aşımına uğradı.")}</p>}
    {report && <div role="status" className="network-report">
      <p>{verdicts[report.verdict]}</p>
      {report.hosts.map(h => <div key={h.host}><strong>{h.host}</strong>
        <span>{t("System", "Sistem")}: {status(h.system)} · {t("Secure", "Güvenli")}: {status(h.secure)}</span>
      </div>)}
    </div>}
  </Group>;
}
