import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createStore } from "../lib/store";
import { toast } from "./toasts";
import { t } from "../lib/i18n";
import { router, tabRoute } from "./router";
import { save } from "../lib/storage";

export const updates = createStore({ version: null as string | null, installing: false });

export async function updateNow() {
  if (updates.get().installing) return;
  updates.set({ installing: true });
  try {
    await invoke("update_now");
  } catch (e) {
    updates.set({ installing: false });
    if (e === "busy") toast(t("Finish recordings and downloads first.", "Önce devam eden kayıt ve indirmeleri bitir."));
    else if (e === "notReady") toast(t("No update is ready yet.", "Henüz hazır bir güncelleme yok."));
    else toast(t("Update failed. Check disk space and folder permissions.", "Güncelleme kurulamadı. Disk alanını ve klasör izinlerini kontrol et."));
  }
}

function ready(version: string) {
  if (updates.get().version === version) return;
  // The installer can restart immediately or apply on normal exit. Capture both.
  const stash = () => {
    const { tabs, active } = router.get();
    save("updateTabs", { version: updates.get().version, routes: tabs.map(tabRoute), active: tabs.findIndex(tab => tab.id === active) });
  };
  if (!updates.get().version) router.subscribe(stash);
  updates.set({ version });
  stash();
  toast(t(`KickFlex ${version} is ready. It will install when you exit.`, `KickFlex ${version} hazır. Kapatınca otomatik kurulacak.`),
    { label: t("Restart now", "Şimdi yeniden başlat"), run: updateNow }, 10_000);
}

export async function initUpdates() {
  await listen<string>("update:ready", ({ payload }) => ready(payload), { target: "main" });
  const version = await invoke<string | null>("update_ready");
  if (version && !updates.get().version) ready(version);
}
