/** The panels of streamer mode, side by side in columns. Every size is a share of 100. */
export const PANELS = ["chat", "songs", "rewards", "links", "events", "video", "mod", "log", "people", "stats"] as const;
export type PanelId = (typeof PANELS)[number];
export type Side = "left" | "right" | "top" | "bottom";
export type Column = { w: number; panels: { id: PanelId; h: number }[] };
export type Deck = Column[];
export type Rect = { x: number; y: number; w: number; h: number };

const column = (w: number, ...panels: [PanelId, number][]): Column => ({ w, panels: panels.map(([id, h]) => ({ id, h })) });
export const PRESETS = {
  streamer: [column(28, ["songs", 60], ["links", 40]), column(72, ["chat", 100])],
  full: [column(29, ["songs", 40], ["rewards", 34], ["links", 26]), column(43, ["chat", 100]), column(28, ["video", 34], ["events", 66])],
  moderator: [column(32, ["video", 42], ["events", 58]), column(38, ["chat", 100]), column(30, ["mod", 55], ["log", 45])],
  chat: [column(100, ["chat", 100])],
} satisfies Record<string, Deck>;

const share = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n > 0;

/** Stored layouts are data from outside: known panels, each once, and the chat always there. */
export function isDeck(v: unknown): v is Deck {
  if (!Array.isArray(v)) return false;
  const seen = new Set<unknown>();
  const ok = v.every((c) => c && share(c.w) && Array.isArray(c.panels) && c.panels.length > 0 && c.panels.every((p: Column["panels"][number]) => {
    if (!p || !share(p.h) || !PANELS.includes(p.id) || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  }));
  return ok && seen.has("chat");
}

/** Drops empty columns and fills the space. */
function fill(deck: Deck): Deck {
  const columns = deck.filter((c) => c.panels.length);
  const wide = columns.reduce((n, c) => n + c.w, 0);
  return columns.map((c) => {
    const high = c.panels.reduce((n, p) => n + p.h, 0);
    return { w: (c.w / wide) * 100, panels: c.panels.map((p) => ({ id: p.id, h: (p.h / high) * 100 })) };
  });
}

const without = (deck: Deck, id: PanelId): Deck => deck.map((c) => ({ ...c, panels: c.panels.filter((p) => p.id !== id) }));
export const has = (deck: Deck, id: PanelId) => deck.some((c) => c.panels.some((p) => p.id === id));
export const remove = (deck: Deck, id: PanelId): Deck => id === "chat" ? deck : fill(without(deck, id));

/** Puts a panel next to another one, which gives up half its space; a whole column that only changes places keeps its width. */
export function place(deck: Deck, id: PanelId, target: PanelId, side: Side): Deck {
  if (id === target || !has(deck, target)) return deck;
  const after = side === "right" || side === "bottom" ? 1 : 0;
  const own = deck.find((c) => c.panels.length === 1 && c.panels[0].id === id)?.w;
  return fill(without(deck, id).flatMap((c) => {
    const at = c.panels.findIndex((p) => p.id === target);
    if (at < 0) return [c];
    if (side === "left" || side === "right") {
      const old = own ? c : { ...c, w: c.w / 2 };
      const fresh = column(own ?? c.w / 2, [id, 100]);
      return after ? [old, fresh] : [fresh, old];
    }
    const h = c.panels[at].h / 2;
    const panels = c.panels.map((p, i) => (i === at ? { ...p, h } : p));
    panels.splice(at + after, 0, { id, h });
    return [{ ...c, panels }];
  }));
}

/** Joins the emptiest column beside the chat, or opens one to its left. */
export function add(deck: Deck, id: PanelId): Deck {
  if (has(deck, id)) return deck;
  const free = deck.filter((c) => !c.panels.some((p) => p.id === "chat")).sort((a, b) => a.panels.length - b.panels.length)[0];
  if (!free) return fill([column(40, [id, 100]), ...deck]);
  const h = 100 / free.panels.length;
  return fill(deck.map((c) => (c === free ? { ...c, panels: [...c.panels, { id, h }] } : c)));
}

/** One step in a direction, for the keyboard and the menu; null when there is nowhere to go. */
export function step(deck: Deck, id: PanelId, side: Side): Deck | null {
  const x = deck.findIndex((c) => c.panels.some((p) => p.id === id));
  if (x < 0) return null;
  const { panels } = deck[x];
  const y = panels.findIndex((p) => p.id === id);
  const forward = side === "right" || side === "bottom" ? 1 : -1;
  if (side === "top" || side === "bottom") {
    const other = panels[y + forward];
    if (!other) return null;
    const swapped = panels.slice();
    swapped[y + forward] = panels[y];
    swapped[y] = other;
    return deck.map((c, i) => (i === x ? { ...c, panels: swapped } : c));
  }
  const next = deck[x + forward];
  if (next) {
    // Alone in both columns, they trade places and keep their widths.
    if (panels.length === 1 && next.panels.length === 1) {
      return deck.map((c, i) => (i === x ? next : i === x + forward ? deck[x] : c));
    }
    return place(deck, id, next.panels[Math.min(y, next.panels.length - 1)].id, "bottom");
  }
  if (panels.length === 1) return null;
  const rest = without(deck, id).map((c, i) => (i === x ? { ...c, w: c.w / 2 } : c));
  rest.splice(forward > 0 ? x + 1 : x, 0, column(deck[x].w / 2, [id, 100]));
  return fill(rest);
}

/** Moves the edge after column `x`, or after panel `y` in it, by `by`; both neighbours keep at least `min`. */
export function resize(deck: Deck, x: number, y: number | null, by: number, min: number): Deck {
  const sizes = y === null ? deck.map((c) => c.w) : deck[x].panels.map((p) => p.h);
  const i = y ?? x;
  const both = sizes[i] + sizes[i + 1];
  const least = Math.min(min, both / 2);
  const first = Math.min(both - least, Math.max(least, sizes[i] + by));
  const size = (n: number, old: number) => (n === i ? first : n === i + 1 ? both - first : old);
  return y === null
    ? deck.map((c, n) => ({ ...c, w: size(n, c.w) }))
    : deck.map((c, n) => (n === x ? { ...c, panels: c.panels.map((p, k) => ({ ...p, h: size(k, p.h) })) } : c));
}

/** Where everything goes, in percent; panels keep one flat list, so moving one never restarts it. */
export function rects(deck: Deck) {
  const panels = new Map<PanelId, Rect>();
  const edges: { x: number; y: number | null; at: Rect }[] = [];
  let left = 0;
  deck.forEach((c, x) => {
    let top = 0;
    c.panels.forEach((p, y) => {
      panels.set(p.id, { x: left, y: top, w: c.w, h: p.h });
      top += p.h;
      if (y < c.panels.length - 1) edges.push({ x, y, at: { x: left, y: top, w: c.w, h: 0 } });
    });
    left += c.w;
    if (x < deck.length - 1) edges.push({ x, y: null, at: { x: left, y: 0, w: 0, h: 100 } });
  });
  return { panels, edges };
}
