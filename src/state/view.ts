import { useEffect, useLayoutEffect } from "react";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { isChatOpen, useChatOpen } from "./chat";
import { multi, useMulti } from "../multi/state";
import { player, setFullscreen, setTheater, stop, usePlayer } from "./player";
import { prefs, usePref } from "./prefs";
import { createStore, useStore } from "../lib/store";
import { navigate, useRoute } from "./router";

// A temporary view of this channel, never a preference for the next one.
const streamer = createStore({ slug: null as string | null });

export function enterStreamer(slug: string) {
  // Chat may be following the mini-player on a different page.
  navigate({ name: "channel", slug });
  streamer.set({ slug });
}

/** The channel page of somebody being watched or heard, out of any mode that would hide it. */
export function openStreamer(slug: string) {
  if (player.get().fullscreen) void setFullscreen(false);
  setTheater(false);
  navigate({ name: "channel", slug });
}

export const exitStreamer = () => streamer.set({ slug: null });
export const inStreamer = () => streamer.get().slug !== null;

export function useStreamer() {
  const route = useRoute();
  const slug = useStore(streamer, (s) => s.slug);
  const active = route.name === "channel" && route.slug === slug;
  const video = usePref("deck").some((c) => c.panels.some((p) => p.id === "video"));
  const playing = usePlayer((s) => active && !video && !!s.source);
  const cinema = useCinema();
  useLayoutEffect(() => {
    // Fullscreen and theater are the ordinary view's.
    if (slug && (!active || cinema)) exitStreamer();
    // Also release a late load that finished after the channel page unmounted.
    if (playing) stop();
  }, [active, playing, slug, cinema]);
  return active;
}

/** Theater and fullscreen share one view: video and, if open, chat fill the whole window. */
export const inCinema = () => {
  const s = player.get();
  return !!s.source && (s.theater || s.fullscreen);
};
/** Only the pictures and the chat fill the window: cinema, or the multi view at full screen. */
export const useWide = () => {
  const full = useMulti((s) => s.full);
  return useCinema() || full;
};
export const useCinema = () => usePlayer((s) => !!s.source && (s.theater || s.fullscreen));

export function useChatShown() {
  const cinema = useWide();
  const normal = usePref("chatOpen");
  const theater = usePref("theaterChatOpen");
  const available = useChatOpen();
  return available && (cinema ? theater : normal);
}

/** Each view remembers on its own whether chat is open. */
export function toggleChat() {
  if (!isChatOpen()) return;
  const p = prefs.get();
  prefs.set(inCinema() || multi.get().full ? { theaterChatOpen: !p.theaterChatOpen } : { chatOpen: !p.chatOpen });
}

/** Interface zoom: what the user chose, or larger on big screens that Windows doesn't scale. */
export function useZoom(card: boolean) {
  const chosen = usePref("zoom");
  // The podcast card is as large as its window, whatever the app is zoomed to.
  const zoom = card ? 1 : chosen;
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

