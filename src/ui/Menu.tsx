import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createStore, useStore } from "../lib/store";
import { GlassLens } from "./Glass";
import { Icon, type IconName } from "./Icon";

export type MenuItem =
  | { label: string; icon?: IconName; checked?: boolean; hint?: string; disabled?: boolean; onSelect: () => void }
  | { sep: true }
  | { header: string };

type MenuState = {
  open: { anchor: HTMLElement; items: MenuItem[]; align: "start" | "end"; side: "bottom" | "top" } | null;
};

const menu = createStore<MenuState>({ open: null });

/** Opens a menu under (or above) `anchor`. Clicking the same anchor again closes it. */
export function openMenu(
  anchor: HTMLElement,
  items: MenuItem[],
  opts: { align?: "start" | "end"; side?: "bottom" | "top" } = {},
) {
  const cur = menu.get().open;
  if (cur?.anchor === anchor) {
    closeMenu();
    return;
  }
  anchor.setAttribute("aria-expanded", "true");
  cur?.anchor.removeAttribute("aria-expanded");
  menu.set({ open: { anchor, items, align: opts.align ?? "start", side: opts.side ?? "bottom" } });
}

export function closeMenu() {
  menu.get().open?.anchor.removeAttribute("aria-expanded");
  menu.set({ open: null });
}

const selectable = (i: MenuItem): i is Extract<MenuItem, { onSelect: () => void }> => "onSelect" in i && !i.disabled;

export function MenuHost() {
  const open = useStore(menu, (s) => s.open);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [active, setActive] = useState(-1);

  useLayoutEffect(() => {
    setActive(-1);
    const el = ref.current;
    if (!open || !el) {
      setPos(null);
      return;
    }
    const r = open.anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const gap = 6;
    let y = open.side === "top" ? r.top - h - gap : r.bottom + gap;
    if (open.side === "bottom" && y + h > window.innerHeight - 8) y = r.top - h - gap;
    if (open.side === "top" && y < 8) y = r.bottom + gap;
    let x = open.align === "end" ? r.right - w : r.left;
    x = Math.min(Math.max(8, x), window.innerWidth - w - 8);
    setPos({ x: Math.round(x), y: Math.round(Math.max(8, y)) });
  }, [open]);

  // Hidden until it is placed, and a hidden menu cannot take the focus its keys need.
  useLayoutEffect(() => {
    if (pos) ref.current?.focus({ preventScroll: true });
  }, [pos]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target instanceof Node ? e.target : null;
      if (t && (ref.current?.contains(t) || open.anchor.contains(t))) return;
      closeMenu();
    };
    const close = () => closeMenu();
    // Chat scrolls by itself with every message; only a list that carries the anchor away matters.
    const scrolled = (e: Event) => {
      if (e.target instanceof Node && e.target.contains(open.anchor)) closeMenu();
    };
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("resize", close);
    document.addEventListener("scroll", scrolled, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", scrolled, true);
    };
  }, [open]);

  if (!open) return null;
  const items = open.items;
  const hasChecks = items.some((it) => "checked" in it && it.checked !== undefined);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      closeMenu();
      open.anchor.focus();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const dir = e.key === "ArrowDown" ? 1 : -1;
      let i = active;
      for (let n = 0; n < items.length; n++) {
        i = (i + dir + items.length) % items.length;
        if (selectable(items[i])) break;
      }
      setActive(i);
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && active >= 0) {
      e.preventDefault();
      const item = items[active];
      if (selectable(item)) {
        closeMenu();
        item.onSelect();
      }
    }
  };

  return (
    <div
      ref={ref}
      className="menu glass"
      role="menu"
      tabIndex={-1}
      onKeyDown={onKey}
      style={pos ? { transform: `translate(${pos.x}px, ${pos.y}px)` } : { visibility: "hidden" }}
      data-shown={pos ? "" : undefined}
    >
      {items.map((item, i) => {
        if ("sep" in item) return <div key={i} className="menu-sep" role="separator" />;
        if ("header" in item)
          return (
            <div key={i} className="menu-header">
              {item.header}
            </div>
          );
        return (
          <button
            key={i}
            type="button"
            role={item.checked !== undefined ? "menuitemradio" : "menuitem"}
            aria-checked={item.checked}
            className="menu-item"
            data-active={i === active ? "" : undefined}
            disabled={item.disabled}
            onPointerEnter={() => setActive(i)}
            onClick={() => {
              closeMenu();
              item.onSelect();
            }}
          >
            {hasChecks && (
              <span className="menu-check">{item.checked && <Icon name="check" size={14} />}</span>
            )}
            {item.icon && <Icon name={item.icon} size={14} />}
            <span className="menu-label">{item.label}</span>
            {item.hint && <span className="menu-hint">{item.hint}</span>}
          </button>
        );
      })}
      <GlassLens />
    </div>
  );
}
