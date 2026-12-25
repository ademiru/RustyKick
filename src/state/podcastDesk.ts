import { LogicalSize, PhysicalPosition, PhysicalSize } from "@tauri-apps/api/dpi";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { t } from "../lib/i18n";
import { arrayOf, isNum, load, save } from "../lib/storage";
import { createStore, useStore } from "../lib/store";
import { player } from "./player";
import { prefs } from "./prefs";
import { toast } from "./toasts";

/**
 * The whole window as a small card above every other program. Nothing else of the app is drawn
 * meanwhile, which is also what makes it light.
 */
export const podcastDesk = createStore({ on: false });
export const usePodcastDesk = () => useStore(podcastDesk, (s) => s.on);

const CARD_W = 420;
/** A recording has its timeline below; a live stream needs no line. */
const cardHeight = () => (player.get().source?.kind === "live" ? 152 : 184);
const NORMAL_MIN = new LogicalSize(1100, 680);
const isSpot = (v: unknown): v is number[] => arrayOf(isNum)(v) && v.length === 2;

let before: { size: PhysicalSize; at: PhysicalPosition; maximized: boolean } | null = null;
let busy = false;

export async function enterDesk() {
  if (busy || podcastDesk.get().on) return;
  busy = true;
  const win = getCurrentWindow();
  try {
    const maximized = await win.isMaximized();
    if (maximized) await win.toggleMaximize();
    before = { size: await win.innerSize(), at: await win.outerPosition(), maximized };
    const monitor = await currentMonitor();
    const scale = monitor?.scaleFactor ?? 1;
    // The card is drawn first, so the full page is never seen squeezed into it.
    podcastDesk.set({ on: true });
    const card = new LogicalSize(CARD_W, cardHeight());
    await win.setMinSize(card);
    await win.setSize(card);
    await win.setResizable(false);
    await win.setAlwaysOnTop(true);
    if (monitor) {
      const { position, size } = monitor.workArea;
      const w = card.width * scale, h = card.height * scale, gap = 20 * scale;
      const last = load<number[]>("podcastSpot", [], isSpot);
      const fits = last.length && last[0] >= position.x - w / 2 && last[0] <= position.x + size.width - w / 2 && last[1] >= position.y && last[1] <= position.y + size.height - h / 2;
      await win.setPosition(new PhysicalPosition(
        Math.round(fits ? last[0] : position.x + size.width - w - gap),
        Math.round(fits ? last[1] : position.y + size.height - h - gap),
      ));
    }
  } catch {
    busy = false;
    await leaveDesk();
    toast(t("The podcast card could not leave the window", "Podcast kartı pencereden çıkarılamadı"));
  } finally {
    busy = false;
  }
}

/** Puts the window back where and as it was. */
export async function leaveDesk() {
  if (busy || !podcastDesk.get().on) return;
  busy = true;
  const win = getCurrentWindow();
  try {
    const { x, y } = await win.outerPosition();
    save("podcastSpot", [x, y]);
    await win.setAlwaysOnTop(false);
    await win.setResizable(true);
    if (before) {
      await win.setSize(before.size);
      await win.setPosition(before.at);
    }
    await win.setMinSize(NORMAL_MIN);
    if (before?.maximized) await win.toggleMaximize();
  } catch {
    // Whatever Windows refused, the app itself must come back.
  } finally {
    podcastDesk.set({ on: false });
    before = null;
    busy = false;
  }
}

// Nothing left to listen to, or the picture is wanted: the card has no reason to stay.
const check = () => {
  if (podcastDesk.get().on && (!player.get().source || !prefs.get().podcast)) void leaveDesk();
};
player.subscribe(check);
prefs.subscribe(check);
