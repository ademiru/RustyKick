import { createStore } from "../lib/store";

export type SettingsTab = "view" | "player" | "theater" | "chat" | "messages" | "moderation" | "filters" | "app";
export type Panel =
  | { type: "settings"; tab: SettingsTab; anchor: DOMRect }
  | { type: "moments"; anchor: DOMRect }
  | { type: "grabs"; anchor: DOMRect }
  | { type: "player"; anchor: DOMRect }
  | { type: "playerLook"; anchor: DOMRect }
  | { type: "user"; username: string; slug: string; anchor: DOMRect };

/** At most one floating panel is open. */
export const panels = createStore({ open: null as Panel | null });

export const closePanel = () => panels.set({ open: null });

export function openSettings(el: HTMLElement, tab: SettingsTab) {
  if (panels.get().open?.type === "settings") closePanel();
  else panels.set({ open: { type: "settings", tab, anchor: el.getBoundingClientRect() } });
}

export function openPlayerPanel(el: HTMLElement) {
  if (panels.get().open?.type === "player") closePanel();
  else panels.set({ open: { type: "player", anchor: el.getBoundingClientRect() } });
}

export function openPlayerLook(el: HTMLElement) {
  if (panels.get().open?.type === "playerLook") closePanel();
  else panels.set({ open: { type: "playerLook", anchor: el.getBoundingClientRect() } });
}

export function openMoments(el: HTMLElement) {
  if (panels.get().open?.type === "moments") closePanel();
  else panels.set({ open: { type: "moments", anchor: el.getBoundingClientRect() } });
}

export function openGrabs(el: HTMLElement) {
  if (panels.get().open?.type === "grabs") closePanel();
  else panels.set({ open: { type: "grabs", anchor: el.getBoundingClientRect() } });
}

export const openUser = (el: HTMLElement, username: string, slug: string) =>
  panels.set({ open: { type: "user", username, slug, anchor: el.getBoundingClientRect() } });
