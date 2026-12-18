import { openUrl } from "@tauri-apps/plugin-opener";
import type { MenuItem } from "../ui/Menu";
import { hideCategory, hideChannel, library, togglePin, type ChannelRef } from "./library";
import { toast } from "./toasts";

export const kickUrl = (path: string) => `https://kick.com/${path}`;

export async function copyText(text: string, done = "Bağlantı kopyalandı") {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast("Panoya kopyalanamadı");
  }
}

export function openExternal(url: string) {
  openUrl(url).catch(() => toast("Tarayıcı açılamadı"));
}

/** Shared ⋯ / context menu for anything that is a channel. */
export function channelMenu(ref: ChannelRef): MenuItem[] {
  const pinned = library.get().pinned.some((p) => p.slug === ref.slug);
  return [
    {
      label: pinned ? "Sabitlemeyi kaldır" : "Sabitle",
      icon: "pin",
      onSelect: () => toast(togglePin(ref) ? `${ref.name} sabitlendi` : `${ref.name} sabitlenenlerden çıkarıldı`),
    },
    { label: "Bağlantıyı kopyala", icon: "link", onSelect: () => void copyText(kickUrl(ref.slug)) },
    { label: "kick.com'da aç", icon: "external", onSelect: () => openExternal(kickUrl(ref.slug)) },
    { sep: true },
    {
      label: "Bu kanalı gizle",
      icon: "eyeOff",
      onSelect: () => {
        hideChannel(ref);
        toast(`${ref.name} gizlendi`, { label: "Geri al", run: () => hideChannel(ref, false) });
      },
    },
  ];
}

export function categoryMenu(c: { slug: string; name: string }): MenuItem[] {
  return [
    {
      label: "Bu kategoriyi gizle",
      icon: "eyeOff",
      onSelect: () => {
        hideCategory(c);
        toast(`${c.name} gizlendi`, { label: "Geri al", run: () => hideCategory(c, false) });
      },
    },
  ];
}
