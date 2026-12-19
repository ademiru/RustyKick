import { createStore, useStore } from "../lib/store";

export type Route =
  | { name: "home" }
  | { name: "search"; q?: string }
  | { name: "recent" }
  | { name: "following" }
  | { name: "categories" }
  | { name: "category"; slug: string }
  | { name: "clips" }
  | { name: "rewards" }
  | { name: "channel"; slug: string };

type Entry = { route: Route; key: number; scroll: number };

let seq = 0;
const entry = (route: Route): Entry => ({ route, key: ++seq, scroll: 0 });

export const router = createStore({
  stack: [entry({ name: "home" })] as Entry[],
  index: 0,
});

/** The content island's scroll container registers itself so entries can restore scroll. */
let scroller: HTMLElement | null = null;
export function setScroller(el: HTMLElement | null) {
  scroller = el;
}

/** Brings the top of the current page (the channel stage) into view. */
export function scrollToTop() {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  scroller?.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
}

function rememberScroll() {
  const { stack, index } = router.get();
  if (scroller) stack[index].scroll = scroller.scrollTop;
}

export function navigate(route: Route) {
  const { stack, index } = router.get();
  if (JSON.stringify(stack[index].route) === JSON.stringify(route)) {
    scroller?.scrollTo({ top: 0 });
    return;
  }
  rememberScroll();
  const next = [...stack.slice(0, index + 1), entry(route)].slice(-100);
  router.set({ stack: next, index: next.length - 1 });
}

/** Rewrites the current entry in place (same page instance), e.g. to keep a search query in history. */
export function replaceRoute(route: Route) {
  const { stack, index } = router.get();
  const next = stack.slice();
  next[index] = { ...next[index], route };
  router.set({ stack: next });
}

export function back() {
  const { index } = router.get();
  if (index === 0) return;
  rememberScroll();
  router.set({ index: index - 1 });
}

export function forward() {
  const { stack, index } = router.get();
  if (index >= stack.length - 1) return;
  rememberScroll();
  router.set({ index: index + 1 });
}

/** Remounts the current page so every query on it refetches. */
export function refresh() {
  const { stack, index } = router.get();
  const next = stack.slice();
  next[index] = { ...next[index], key: ++seq, scroll: scroller?.scrollTop ?? 0 };
  router.set({ stack: next });
}

export function currentEntry(): Entry {
  const { stack, index } = router.get();
  return stack[index];
}

export function useEntry(): Entry {
  return useStore(router, (s) => s.stack[s.index]);
}

export function useRoute(): Route {
  return useEntry().route;
}

export function useNav() {
  return useStore(router, (s) => (s.index > 0 ? 1 : 0) | (s.index < s.stack.length - 1 ? 2 : 0));
}
