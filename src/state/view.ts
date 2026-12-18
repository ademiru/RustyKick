import { useEffect } from "react";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { useStore } from "../lib/store";
import { chat } from "./chat";
import { player, usePlayer } from "./player";
import { prefs, usePref } from "./prefs";

/** Theater and fullscreen share one view: video and, if open, chat fill the whole window. */
export const inCinema = () => {
  const s = player.get();
  return !!s.source && (s.theater || s.fullscreen);
};
export const useCinema = () => usePlayer((s) => !!s.source && (s.theater || s.fullscreen));

export function useChatShown() {
  const cinema = useCinema();
  const normal = usePref("chatOpen");
  const theater = usePref("theaterChatOpen");
  const available = useStore(chat, (s) => s.target !== null);
  return available && (cinema ? theater : normal);
}

/** Each view remembers on its own whether chat is open. */
export function toggleChat() {
  if (!chat.get().target) return;
  const p = prefs.get();
  prefs.set(inCinema() ? { theaterChatOpen: !p.theaterChatOpen } : { chatOpen: !p.chatOpen });
}

/** Interface zoom: what the user chose, or larger on big screens that Windows doesn't scale. */
export function useZoom() {
  const zoom = usePref("zoom");
  useEffect(() => {
    let alive = true;
    const win = getCurrentWindow();
    const apply = async () => {
      let z = zoom;
      if (!z) {
        const m = await currentMonitor().catch(() => null);
        const size = await win.innerSize().catch(() => null);
        z = m && size && size.width / m.scaleFactor >= 2200 ? 1.15 : 1;
      }
      if (alive) await getCurrentWebview().setZoom(z).catch(() => {});
    };
    void apply();
    const off = win.onResized(() => void apply());
    return () => {
      alive = false;
      void off.then((fn) => fn());
    };
  }, [zoom]);
}

/**
 * One set of controls at a time: a video on the page or in cinema carries its own, so the bar is
 * only there while the picture sits in the corner.
 */
export const useBarShown = () => usePlayer((s) => !!s.source && s.slot === "mini");
