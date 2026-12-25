import { createStore, useStore } from "../lib/store";
import { forget, isObj, load } from "../lib/storage";
import { version } from "../../package.json";
import { readHandoff } from "./updateTabs";

export type Route =
  | { name: "home" }
  | { name: "search"; q?: string }
  | { name: "recent" }
  | { name: "following" }
  | { name: "categories" }
  | { name: "category"; slug: string }
  | { name: "clips" }
  | { name: "rewards" }
  | { name: "multi" }
  | { name: "channel"; slug: string };

type Entry = { route: Route; key: number; scroll: number };
/** A tab keeps its own pages, as in a browser. */
export type Tab = { id: number; stack: Entry[]; index: number };
type State = { tabs: Tab[]; active: number };

const MAX_TABS = 12;

let seq = 0;
const entry = (route: Route): Entry => ({ route, key: ++seq, scroll: 0 });
const newTab = (route: Route): Tab => ({ id: ++seq, stack: [entry(route)], index: 0 });
/** The tabs came back after an update. */
export let restored = false;
function initialTabs(): State {
  const saved = load<Record<string, unknown> | null>("updateTabs", null, isObj);
  const handoff = readHandoff(saved, version, MAX_TABS);
  if (saved) forget("updateTabs");
  restored = !!handoff;
  const tabs = handoff ? handoff.routes.map(newTab) : [newTab({ name: "home" })];
  return { tabs, active: tabs[handoff?.active ?? 0].id };
}

export const router = createStore<State>(initialTabs());

const activeOf = (s: State) => s.tabs.find((tab) => tab.id === s.active)!;
const current = () => activeOf(router.get());
const update = (patch: Partial<Tab>) =>
  router.set((s) => ({ tabs: s.tabs.map((tab) => (tab.id === s.active ? { ...tab, ...patch } : tab)) }));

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
  const { stack, index } = current();
  if (scroller) stack[index].scroll = scroller.scrollTop;
}

const same = (a: Route, b: Route) => JSON.stringify(a) === JSON.stringify(b);

let aside = false;
let refused = false;
/**
 * While `run` is at work, navigation opens background tabs instead of leaving the page.
 * False when there was no room for one.
 */
export function openingAside(run: () => void): boolean {
  aside = true;
  refused = false;
  try {
    run();
  } finally {
    aside = false;
  }
  return !refused;
}
export const isOpeningAside = () => aside;

export function navigate(route: Route) {
  if (aside) {
    refused = !openTab(route, false);
    return;
  }
  const { stack, index } = current();
  if (same(stack[index].route, route)) {
    scroller?.scrollTo({ top: 0 });
    return;
  }
  rememberScroll();
  const next = [...stack.slice(0, index + 1), entry(route)].slice(-100);
  update({ stack: next, index: next.length - 1 });
}

/** Rewrites the current entry in place (same page instance), e.g. to keep a search query in history. */
export function replaceRoute(route: Route) {
  const { stack, index } = current();
  const next = stack.slice();
  next[index] = { ...next[index], route };
  update({ stack: next });
}

/** Goes `by` pages through this tab's history; nowhere past either end. */
export function travel(by: number) {
  const { stack, index } = current();
  if (!by || !stack[index + by]) return;
  rememberScroll();
  update({ index: index + by });
}
export const back = () => travel(-1);
export const forward = () => travel(1);

/** The pages one way through this tab's history, nearest first. */
export function pagesAhead(way: -1 | 1): Route[] {
  const { stack, index } = current();
  const routes = (way < 0 ? stack.slice(0, index).reverse() : stack.slice(index + 1)).map((e) => e.route);
  return routes.slice(0, 12);
}

/** Builds the current page anew, where it was scrolled to. */
export function remountPage() {
  const { stack, index } = current();
  const next = stack.slice();
  next[index] = { ...next[index], key: ++seq, scroll: scroller?.scrollTop ?? 0 };
  update({ stack: next });
}

// ---------------------------------------------------------------- tabs

export const tabRoute = (tab: Tab): Route => tab.stack[tab.index].route;

/** Opens a tab; false when there are too many. A page that already has one is not opened twice. */
export function openTab(route: Route, select: boolean): boolean {
  const { tabs, active } = router.get();
  const open = route.name === "home" ? undefined : tabs.find((tab) => same(tabRoute(tab), route));
  if (open) {
    if (select) selectTab(open.id);
    return true;
  }
  if (tabs.length >= MAX_TABS) return false;
  const tab = newTab(route);
  if (select) rememberScroll();
  router.set({ tabs: [...tabs, tab], active: select ? tab.id : active });
  return true;
}

export function selectTab(id: number) {
  if (id === router.get().active) return;
  rememberScroll();
  router.set({ active: id });
}

/** The last tab stays: without one there is no page to show. */
export function closeTab(id: number) {
  const { tabs, active } = router.get();
  const at = tabs.findIndex((tab) => tab.id === id);
  if (at < 0 || tabs.length === 1) return;
  const next = tabs.filter((tab) => tab.id !== id);
  router.set({ tabs: next, active: id === active ? next[Math.min(at, next.length - 1)].id : active });
}

export function stepTab(by: number) {
  const { tabs, active } = router.get();
  const at = tabs.findIndex((tab) => tab.id === active);
  selectTab(tabs[(at + by + tabs.length) % tabs.length].id);
}

export function moveTab(id: number, to: number) {
  const { tabs } = router.get();
  const from = tabs.findIndex((tab) => tab.id === id);
  if (from < 0 || from === to) return;
  const next = tabs.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  router.set({ tabs: next });
}

// ---------------------------------------------------------------- hooks

export function useEntry(): Entry {
  return useStore(router, (s) => {
    const { stack, index } = activeOf(s);
    return stack[index];
  });
}

export function useRoute(): Route {
  return useEntry().route;
}

export function useNav() {
  return useStore(router, (s) => {
    const { stack, index } = activeOf(s);
    return (index > 0 ? 1 : 0) | (index < stack.length - 1 ? 2 : 0);
  });
}
