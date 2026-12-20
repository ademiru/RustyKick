import { t } from "../lib/i18n";
import { endMultiQuietly } from "../multi/state";
import { player, stop } from "./player";
import { closeTab, openingAside, openTab, router, tabRoute, type Route } from "./router";
import { toast } from "./toasts";

const tooMany = () => toast(t("Too many tabs are open. Close one first.", "Çok fazla sekme açık. Önce birini kapat."));

export function openInTab(route: Route, select = true) {
  if (!openTab(route, select)) tooMany();
}

/** Closes a tab. The stream that played in it ends too, unless another tab shows the same channel. */
export function shutTab(id: number) {
  const { tabs } = router.get();
  const tab = tabs.find((x) => x.id === id);
  if (!tab || tabs.length === 1) return;
  const playing = player.get().source?.channel.slug;
  const shows = (r: Route) => r.name === "channel" && r.slug === playing;
  if (tabRoute(tab).name === "multi") endMultiQuietly();
  else if (shows(tabRoute(tab)) && !tabs.some((x) => x.id !== id && shows(tabRoute(x)))) stop();
  closeTab(id);
}

/** What leads to another page when clicked. Recordings and clips play in place, so they stay out. */
const LINKS = ".tile-live, .tile.tile-box, .air, .search-hit, .rk-channel, .rk-destination, .bubble";

/** Middle click, or Ctrl+click, on anything that leads to a page opens it in a background tab. */
export function initTabClicks(): () => void {
  const link = (e: MouseEvent) => (e.target instanceof Element ? e.target.closest<HTMLElement>(LINKS) : null);
  const open = (e: MouseEvent, el: HTMLElement) => {
    e.preventDefault();
    e.stopPropagation();
    if (!openingAside(() => el.click())) tooMany();
  };
  const press = (e: MouseEvent) => {
    if (e.button === 1 && link(e)) e.preventDefault(); // no autoscroll
  };
  const middle = (e: MouseEvent) => {
    const el = e.button === 1 && link(e);
    if (el) open(e, el);
  };
  const ctrl = (e: MouseEvent) => {
    // The click made below arrives here too; it has no Ctrl.
    const el = e.ctrlKey && e.button === 0 && link(e);
    if (el) open(e, el);
  };
  window.addEventListener("mousedown", press);
  window.addEventListener("auxclick", middle);
  window.addEventListener("click", ctrl, true);
  return () => {
    window.removeEventListener("mousedown", press);
    window.removeEventListener("auxclick", middle);
    window.removeEventListener("click", ctrl, true);
  };
}
