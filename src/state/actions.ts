import { openUrl } from "@tauri-apps/plugin-opener";
import { t } from "../lib/i18n";
import type { MenuItem } from "../ui/Menu";
import { hideCategory, hideChannel, library, togglePin, type ChannelRef } from "./library";
import { addToMulti, multi, removeFromMulti } from "../multi/state";
import { openInTab } from "./tabs";
import { toast } from "./toasts";

export const kickUrl = (path: string) => `https://kick.com/${path}`;

export async function copyText(text: string, done = t("Link copied", "Bağlantı kopyalandı")) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast(t("Couldn’t copy to clipboard", "Panoya kopyalanamadı"));
  }
}

export function openExternal(url: string, onOpened?: () => void) {
  const link = URL.parse(url);
  if (!link || !["https:", "http:"].includes(link.protocol) || link.username || link.password) {
    toast(t("Invalid or unsafe link", "Geçersiz veya güvenli olmayan bağlantı"));
    return;
  }
  void openUrl(link.href).then(onOpened, () => toast(t("Couldn’t open the browser", "Tarayıcı açılamadı")));
}

/** Shared ⋯ / context menu for anything that is a channel. */
export function channelMenu(ref: ChannelRef): MenuItem[] {
  const pinned = library.get().pinned.some((p) => p.slug === ref.slug);
  const together = multi.get().list.some((c) => c.slug === ref.slug);
  return [
    { label: t("Open in a new tab", "Yeni sekmede aç"), icon: "plus", onSelect: () => openInTab({ name: "channel", slug: ref.slug }, false) },
    together
      ? { label: t("Remove from multi-view", "Çoklu izlemeden çıkar"), icon: "multi", onSelect: () => removeFromMulti(ref.slug) }
      : { label: t("Add to multi-view", "Çoklu izlemeye ekle"), icon: "multi", onSelect: () => addToMulti(ref) },
    { sep: true },
    {
      label: pinned ? t("Unpin", "Sabitlemeyi kaldır") : t("Pin", "Sabitle"),
      icon: "pin",
      onSelect: () =>
        toast(togglePin(ref)
          ? t(`Pinned ${ref.name}`, `${ref.name} sabitlendi`)
          : t(`Unpinned ${ref.name}`, `${ref.name} sabitlenenlerden çıkarıldı`)),
    },
    { label: t("Copy link", "Bağlantıyı kopyala"), icon: "link", onSelect: () => void copyText(kickUrl(ref.slug)) },
    { label: t("Open on kick.com", "kick.com'da aç"), icon: "external", onSelect: () => openExternal(kickUrl(ref.slug)) },
    { sep: true },
    {
      label: t("Hide this channel", "Bu kanalı gizle"),
      icon: "eyeOff",
      onSelect: () => {
        hideChannel(ref);
        toast(t(`Hidden ${ref.name}`, `${ref.name} gizlendi`), { label: t("Undo", "Geri al"), run: () => hideChannel(ref, false) });
      },
    },
  ];
}

export function categoryMenu(c: { slug: string; name: string }): MenuItem[] {
  return [
    {
      label: t("Hide this category", "Bu kategoriyi gizle"),
      icon: "eyeOff",
      onSelect: () => {
        hideCategory(c);
        toast(t(`Hidden ${c.name}`, `${c.name} gizlendi`), { label: t("Undo", "Geri al"), run: () => hideCategory(c, false) });
      },
    },
  ];
}
