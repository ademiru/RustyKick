import { createStore } from "../lib/store";
import * as layout from "./deckLayout";
import type { Deck, PanelId, Side } from "./deckLayout";
import { prefs, usePref } from "./prefs";

export const useDeck = () => usePref("deck");
export const setDeck = (deck: Deck | null) => {
  if (deck) prefs.set({ deck });
};
export const change = (fn: (deck: Deck) => Deck | null) => setDeck(fn(prefs.get().deck));
export const togglePanel = (id: PanelId) => change((d) => (layout.has(d, id) ? layout.remove(d, id) : layout.add(d, id)));

/** The panel being carried and where it would land. */
export const carry = createStore<{ id: PanelId | null; over: { id: PanelId; side: Side } | null }>({ id: null, over: null });

const SIDES: Side[] = ["left", "right", "top", "bottom"];

function landing(id: PanelId, x: number, y: number) {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-panel]");
  const over = el?.dataset.panel as PanelId | undefined;
  if (!el || !over || over === id) return null;
  const r = el.getBoundingClientRect();
  const near = [(x - r.left) / r.width, (r.right - x) / r.width, (y - r.top) / r.height, (r.bottom - y) / r.height];
  return { id: over, side: SIDES[near.indexOf(Math.min(...near))] };
}

/** Carries a panel by its handle. A press that never moves stays a click. */
export function startCarry(e: React.PointerEvent<HTMLElement>, id: PanelId) {
  if (e.button !== 0) return;
  const el = e.currentTarget;
  const from = [e.clientX, e.clientY];
  let moving = false;
  const move = (ev: PointerEvent) => {
    if (!moving) {
      if (Math.hypot(ev.clientX - from[0], ev.clientY - from[1]) < 6) return;
      moving = true;
      el.setPointerCapture(ev.pointerId);
    }
    const over = landing(id, ev.clientX, ev.clientY);
    const now = carry.get();
    if (now.id !== id || now.over?.id !== over?.id || now.over?.side !== over?.side) carry.set({ id, over });
  };
  const end = (drop: boolean) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", key, true);
    const { over } = carry.get();
    carry.set({ id: null, over: null });
    if (!moving) return;
    // The click that ends a drag must not open the handle's menu.
    const swallow = (ev: Event) => ev.stopPropagation();
    window.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", swallow, true));
    if (drop && over) change((d) => layout.place(d, id, over.id, over.side));
  };
  const up = () => end(true);
  const cancel = () => end(false);
  const key = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape") return;
    ev.preventDefault();
    ev.stopPropagation();
    end(false);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", key, true);
}
