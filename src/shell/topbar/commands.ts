import { language, t } from "../../lib/i18n";
import { openMulti } from "../../multi/state";
import { signIn, signOut, auth } from "../../state/auth";
import { saveScreenshot, toggleRecording } from "../../state/grabs";
import { notifications } from "../../state/notifications";
import { player, setFullscreen, setTheater, togglePip } from "../../state/player";
import { prefs } from "../../state/prefs";
import { refresh } from "../../state/refresh";
import { navigate, type Route } from "../../state/router";
import { enterStreamer, toggleChat } from "../../state/view";
import type { IconName } from "../../ui/Icon";
import { openSettings, type SettingsTab } from "../panels";

export type Command = { id: string; icon: IconName; name: string; other: string; keys?: string; route?: Route; run: () => void };

/** Both languages are searchable, whichever one is shown. */
const command = (id: string, icon: IconName, en: string, tr: string, run: () => void, keys?: string): Command =>
  ({ id, icon, name: t(en, tr), other: language === "tr" ? en : tr, run, keys });
const page = (icon: IconName, en: string, tr: string, route: Route): Command =>
  ({ ...command(`page:${route.name}`, icon, en, tr, () => navigate(route)), route });
const settings = (tab: SettingsTab, en: string, tr: string, keys?: string) =>
  command(`settings:${tab}`, "settings", `Settings: ${en}`, `Ayarlar: ${tr}`, () => {
    const button = document.querySelector<HTMLElement>('.topbar [aria-keyshortcuts="Control+,"]');
    if (button) openSettings(button, tab);
  }, keys);

/** What can be done from here and now; asked for each time the list opens. */
export function commands(slug: string | null): Command[] {
  const p = prefs.get();
  const { source } = player.get();
  const { quietEnabled } = notifications.get();
  const { me } = auth.get();
  const list: Command[] = [];
  if (source) {
    list.push(
      command("theater", "theater", "Theater mode", "Sinema modu", () => setTheater(true), "T"),
      command("fullscreen", "fullscreen", "Full screen", "Tam ekran", () => void setFullscreen(true), "F"),
      command("pip", "mini", "Floating window", "Yüzen pencere", () => void togglePip(), "P"),
      command("shot", "camera", "Save a screenshot", "Ekran görüntüsü al", () => void saveScreenshot(), "S"),
    );
    if (source.kind === "live") list.push(command("record", "record", "Start or stop recording", "Kayıt: başlat veya bitir", () => toggleRecording(source)));
  }
  if (slug) list.push(command("streamer", "chat", "Streamer mode for this channel", "Bu kanalda yayıncı modu", () => enterStreamer(slug)));
  list.push(
    page("home", "Home", "Ana sayfa", { name: "home" }),
    page("heart", "Following", "Takip edilenler", { name: "following" }),
    page("grid", "Categories", "Kategoriler", { name: "categories" }),
    page("clip", "Clips", "Klipler", { name: "clips" }),
    command("page:multi", "multi", "Multi-view", "Çoklu izleme", () => openMulti()),
    page("history", "Recently watched", "Son izlenenler", { name: "recent" }),
    page("gift", "Rewards", "Ödüller", { name: "rewards" }),
    ...(document.querySelector(".id-button") ? [command("identity", "smile" as const, "Name color and badges", "İsim rengi ve rozetler", () => document.querySelector<HTMLElement>(".id-button")?.click())] : []),
    command("chat", "chat", "Show or hide chat", "Sohbeti göster veya gizle", toggleChat, "C"),
    command("sidebar", "sidebar", "Show or hide the sidebar", "Kenar çubuğunu göster veya gizle", () => prefs.set({ sidebarOpen: !p.sidebarOpen })),
    command("quiet", quietEnabled ? "bellOn" : "bell",
      quietEnabled ? "Turn off quiet hours" : "Turn on quiet hours", quietEnabled ? "Sessiz saatleri kapat" : "Sessiz saatleri aç",
      () => notifications.set({ quietEnabled: !quietEnabled })),
    command("refresh", "refresh", "Refresh this page", "Bu sayfayı yenile", () => void refresh(), "F5"),
    settings("view", "Appearance", "Görünüm", "Ctrl ,"),
    settings("player", "Player", "Oynatıcı"),
    settings("theater", "Theater and mini player", "Sinema ve mini oynatıcı"),
    settings("chat", "Chat look", "Sohbet görünümü"),
    settings("messages", "Messages", "Mesajlar"),
    settings("moderation", "Mods and streamers", "Mod ve yayıncı"),
    settings("filters", "Filters", "Filtreler"),
    settings("app", "App and connection", "Uygulama ve bağlantı"),
  );
  for (const [theme, en, tr] of [["kick", "Kick", "Kick"], ["oled", "OLED", "OLED"], ["rust", "Rust", "Pas"]] as const) {
    if (theme !== p.theme) list.push(command(`theme:${theme}`, "sliders", `Theme: ${en}`, `Tema: ${tr}`, () => prefs.set({ theme })));
  }
  list.push(me
    ? command("signout", "logout", "Sign out", "Çıkış yap", () => void signOut())
    : command("signin", "login", "Sign in", "Giriş yap", () => void signIn()));
  return list;
}
