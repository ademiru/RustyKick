import { useEffect } from "react";
import { closeMenu } from "../ui/Menu";
import { leaveDesk, podcastDesk } from "../state/podcastDesk";
import { player, seekBy, seekTo, setFullscreen, setPodcast, setTheater, setVolume, showVolume, toggleMute, togglePip, togglePlay } from "../state/player";
import { prefs } from "../state/prefs";
import { openKick } from "../state/kickLinks";
import { parseKickLink } from "../lib/kickLink";
import { saveScreenshot } from "../state/grabs";
import { exitStreamer, toggleChat } from "../state/view";
import { multi, setMain, setMultiFull, toggleMainSound } from "../multi/state";
import { refresh } from "../state/refresh";
import { back, forward, navigate, router, selectTab, stepTab } from "../state/router";
import { openInTab, shutTab } from "../state/tabs";

function typing(t: EventTarget | null) {
  return t instanceof HTMLElement && (t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA");
}

/**
 * Space/K play, M mute, F fullscreen, T theater, P floating window, C chat, S screenshot, A podcast mode, ←/→ seek (Shift: 1 s), J/L seek, 0–9 tenths of a recording, ↑/↓ volume in theater,
 * Ctrl+T/W new and close tab, Ctrl+Tab next tab, Ctrl+1–9 a tab, 1–6 the main stream of the multi view,
 * Ctrl+V outside a text field opens a copied Kick link, Esc leaves fullscreen/theater, Alt+←/→ and mouse back/forward navigate, Ctrl+K / "/" search, F5 refresh.
 */
export function useShortcuts(streamer: boolean) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key === ",") {
        const settings = document.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Control+,"]');
        if (settings && !e.repeat) {
          e.preventDefault();
          settings.click();
        }
        return;
      }
      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        if (e.key === "ArrowLeft") back();
        else forward();
        return;
      }
      if (podcastDesk.get().on) {
        // Only what the card itself can do.
        if (e.key === "Escape") void leaveDesk();
        if (e.ctrlKey || e.altKey || e.metaKey || !/^( |[kmajl\d]|arrowleft|arrowright)$/i.test(e.key)) return;
      }
      if ((e.ctrlKey && e.key.toLowerCase() === "k") || (e.key === "/" && !typing(e.target))) {
        e.preventDefault();
        // The top bar is away in theater and streamer mode; the search page brings it back.
        const field = document.querySelector<HTMLInputElement>("#global-search");
        if (field) {
          field.focus();
          field.select();
        } else navigate({ name: "search" });
        return;
      }
      if (e.key === "F5" || (e.ctrlKey && e.key.toLowerCase() === "r")) {
        e.preventDefault();
        void refresh();
        return;
      }
      if (e.ctrlKey && !e.altKey && e.key === "Tab") {
        e.preventDefault();
        stepTab(e.shiftKey ? -1 : 1);
        return;
      }
      if (e.ctrlKey && !e.altKey && !e.shiftKey && /^[tw1-9]$/i.test(e.key)) {
        e.preventDefault();
        const { tabs, active } = router.get();
        const k = e.key.toLowerCase();
        if (k === "t") openInTab({ name: "home" });
        else if (k === "w") shutTab(active);
        // 9 is the last tab, as in browsers.
        else selectTab((k === "9" ? tabs[tabs.length - 1] : tabs[Number(k) - 1])?.id ?? active);
        return;
      }
      if (streamer) {
        if (e.key === "Escape" && !typing(e.target) && !e.repeat) exitStreamer();
        return;
      }
      if (e.key === "Escape" && multi.get().full) {
        void setMultiFull(false);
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
      if (multi.get().open) {
        const { list, full } = multi.get();
        if (k === "m") toggleMainSound();
        else if (k === "f" && list.length) void setMultiFull(!full);
        else if (k === "c") toggleChat();
        else if (/^[1-6]$/.test(k) && list[Number(k) - 1]) setMain(list[Number(k) - 1].slug);
        else return;
        closeMenu();
        return;
      }
      if (k === " " || k === "k") {
        if (k === " " && onControl) return;
        e.preventDefault();
        togglePlay();
      } else if (k === "m") {
        toggleMute();
        showVolume();
      } else if (k === "f") void setFullscreen(!player.get().fullscreen);
      else if (k === "t") setTheater(!player.get().theater);
      else if (k === "p") void togglePip();
      else if (k === "c") toggleChat();
      else if (k === "s") void saveScreenshot();
      else if (k === "a" && player.get().source) setPodcast(!prefs.get().podcast);
      else if ((k === "arrowup" || k === "arrowdown") && player.get().slot === "cinema" && !onControl) {
        e.preventDefault();
        setVolume(prefs.get().volume + (k === "arrowup" ? 0.05 : -0.05));
        showVolume();
      } else if ((k === "arrowleft" || k === "arrowright") && !onControl) {
        e.preventDefault();
        // Shift for fine steps: one second instead of ten.
        const step = e.shiftKey ? 1 : 10;
        seekBy(k === "arrowleft" ? -step : step);
      } else if (k === "j" || k === "l") {
        seekBy(k === "j" ? -10 : 10);
      } else if (/^\d$/.test(k) && player.get().duration && player.get().source?.kind !== "live") {
        seekTo((player.get().duration * Number(k)) / 10);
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
    const paste = (e: ClipboardEvent) => {
      const target = !streamer && !typing(e.target) && parseKickLink(e.clipboardData?.getData("text/plain") ?? "");
      if (!target) return;
      e.preventDefault();
      openKick(target);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("mouseup", mouse);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mouseup", mouse);
      window.removeEventListener("paste", paste);
    };
  }, [streamer]);
}
