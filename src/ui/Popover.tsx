import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GlassLens } from "./Glass";

/**
 * Floating panel next to `anchor`. Given an element it follows that element while the page
 * scrolls; given a rect it stays put. Closes on Esc, outside press and window changes.
 */
export function Popover({
  anchor,
  onClose,
  children,
  className,
  label,
  side = "top",
  align = "start",
  maxHeight,
}: {
  anchor: DOMRect | HTMLElement;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  label: string;
  side?: "top" | "left" | "bottom";
  /** Which edge a panel below its anchor shares with it; `center` stands over its middle. */
  align?: "start" | "end" | "center";
  maxHeight?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const at = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      let x = side === "left" ? at.left - w - 8 : align === "center" ? (at.left + at.right - w) / 2 : side === "bottom" && align === "start" ? at.left : at.right - w;
      let y = side === "left" ? at.top - 8 : side === "bottom" ? at.bottom + 6 : at.top - h - 10;
      if (side === "top" && y < 8) y = at.bottom + 8;
      if (side === "left" && x < 8) x = at.right + 8;
      // Over the page rather than the sidebar beside it.
      if (align === "center") x = Math.max(x, (document.querySelector(".island")?.getBoundingClientRect().left ?? 0) + 8);
      x = Math.min(Math.max(8, x), innerWidth - w - 8);
      y = Math.min(Math.max(8, y), innerHeight - h - 8);
      setPos({ x: Math.round(x), y: Math.round(y) });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    const follow = (e: Event) => {
      if (!(e.target instanceof Node && el.contains(e.target))) place();
    };
    if (anchor instanceof Element) document.addEventListener("scroll", follow, true);
    return () => {
      ro.disconnect();
      document.removeEventListener("scroll", follow, true);
    };
  }, [anchor, side, align]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target;
      if (!(t instanceof Element) || ref.current?.contains(t) || t.closest(".menu, .toasts")) return;
      // The opening button toggles the panel itself.
      if (anchor instanceof Element ? anchor.contains(t) : t.closest("[data-popover-anchor]")) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose, anchor]);

  return createPortal(
    <div
      ref={ref}
      className={`popover glass ${className ?? ""}`}
      role="dialog"
      aria-label={label}
      style={pos ? { left: pos.x, top: pos.y, maxHeight } : { visibility: "hidden", maxHeight }}
    >
      {children}
      <GlassLens />
    </div>,
    document.body,
  );
}
