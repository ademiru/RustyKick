import { useEffect } from "react";
import { closeMenu } from "../ui/Menu";
import { player, seekBy, setFullscreen, setTheater, setVolume, toggleMute, togglePlay } from "../state/player";
import { prefs } from "../state/prefs";
import { saveScreenshot } from "../state/grabs";
import { toggleChat } from "../state/view";
import { back, forward, navigate, refresh } from "../state/router";

function typing(t: EventTarget | null) {
  return t instanceof HTMLElement && (t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA");
}

/**
 * Space/K play, M mute, F fullscreen, T theater, C chat, S screenshot, ←/→ seek (Shift: 1 s), ↑/↓ volume in theater,
 * Esc leaves fullscreen/theater, Alt+←/→ and mouse back/forward navigate, Ctrl+K / "/" search, F5 refresh.
 */
export function useShortcuts() {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        if (e.key === "ArrowLeft") back();
        else forward();
        return;
      }
      if ((e.ctrlKey && e.key.toLowerCase() === "k") || (e.key === "/" && !typing(e.target))) {
        e.preventDefault();
        navigate({ name: "search" });
        return;
      }
      if (e.key === "F5" || (e.ctrlKey && e.key.toLowerCase() === "r")) {
        e.preventDefault();
        refresh();
        return;
      }
      if (e.key === "Escape") {
        const s = player.get();
        if (s.fullscreen) void setFullscreen(false);
        else if (s.theater) setTheater(false);
        return;
      }
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      // Buttons and sliders keep Space for themselves.
      const onControl = e.target instanceof HTMLElement && e.target.closest("button, [role=slider], [role=menu]");
      const k = e.key.toLowerCase();
      if (k === " " || k === "k") {
        if (k === " " && onControl) return;
        e.preventDefault();
        togglePlay();
      } else if (k === "m") toggleMute();
      else if (k === "f") void setFullscreen(!player.get().fullscreen);
      else if (k === "t") setTheater(!player.get().theater);
      else if (k === "c") toggleChat();
      else if (k === "s") void saveScreenshot();
      else if ((k === "arrowup" || k === "arrowdown") && player.get().slot === "cinema" && !onControl) {
        e.preventDefault();
        setVolume(prefs.get().volume + (k === "arrowup" ? 0.05 : -0.05));
      } else if ((k === "arrowleft" || k === "arrowright") && !onControl) {
        e.preventDefault();
        // Shift for fine steps: one second instead of ten.
        const step = e.shiftKey ? 1 : 10;
        seekBy(k === "arrowleft" ? -step : step);
      } else return;
      closeMenu();
    };
    const mouse = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        back();
      } else if (e.button === 4) {
        e.preventDefault();
        forward();
      }
    };
    window.addEventListener("keydown", key);
    window.addEventListener("mouseup", mouse);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mouseup", mouse);
    };
  }, []);
}
