import { useEffect, useLayoutEffect, useRef, useState } from "react";

// One delegated tooltip for the whole app: any element with `data-tip` gets it.
// `data-tip-key` adds a shortcut hint, `data-tip-side="top|bottom|left|right"` picks the side.
// Delegation keeps hundreds of chat badges and emotes free of per-element listeners.

type Tip = { text: string; keyHint: string | null; rect: DOMRect; side: string };

const SHOW_DELAY = 450;
const SWITCH_DELAY = 60;

export function TooltipHost() {
  const [tip, setTip] = useState<Tip | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let timer = 0;
    let current: HTMLElement | null = null;
    let visible = false;

    const hide = () => {
      window.clearTimeout(timer);
      current = null;
      if (visible) {
        visible = false;
        setTip(null);
      }
    };

    const over = (e: PointerEvent | FocusEvent) => {
      if (e.type === "focusin" && !(e.target instanceof Element && e.target.matches(":focus-visible"))) return;
      const target = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-tip]") : null;
      if (target === current) return;
      window.clearTimeout(timer);
      current = target;
      if (!target) {
        timer = window.setTimeout(hide, 80);
        return;
      }
      timer = window.setTimeout(
        () => {
          if (current !== target || !target.isConnected) return;
          const text = target.dataset.tip;
          // Buttons whose label collapses at narrow widths only need the tip while it is hidden.
          const label = target.querySelector<HTMLElement>(".btn-label");
          if (!text || (label && label.offsetWidth > 0 && !target.dataset.tipKey)) {
            hide();
            return;
          }
          visible = true;
          setTip({
            text,
            keyHint: target.dataset.tipKey ?? null,
            rect: target.getBoundingClientRect(),
            side: target.dataset.tipSide ?? "top",
          });
        },
        visible ? SWITCH_DELAY : SHOW_DELAY,
      );
    };

    document.addEventListener("pointerover", over);
    document.addEventListener("focusin", over);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("wheel", hide, { passive: true, capture: true });
    window.addEventListener("blur", hide);
    document.addEventListener("keydown", hide, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("focusin", over);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("wheel", hide, true);
      window.removeEventListener("blur", hide);
      document.removeEventListener("keydown", hide, true);
    };
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!tip || !el) {
      setPos(null);
      return;
    }
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const r = tip.rect;
    const gap = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let side = tip.side;
    if (side === "top" && r.top - h - gap < 4) side = "bottom";
    else if (side === "bottom" && r.bottom + h + gap > vh - 4) side = "top";
    let x: number;
    let y: number;
    if (side === "left" || side === "right") {
      x = side === "left" ? r.left - w - gap : r.right + gap;
      y = r.top + r.height / 2 - h / 2;
    } else {
      x = r.left + r.width / 2 - w / 2;
      y = side === "top" ? r.top - h - gap : r.bottom + gap;
    }
    setPos({ x: Math.round(Math.min(Math.max(4, x), vw - w - 4)), y: Math.round(Math.min(Math.max(4, y), vh - h - 4)) });
  }, [tip]);

  if (!tip) return null;
  return (
    <div
      ref={ref}
      className="tooltip"
      role="tooltip"
      style={pos ? { transform: `translate(${pos.x}px, ${pos.y}px)` } : { visibility: "hidden" }}
      data-shown={pos ? "" : undefined}
    >
      <span>{tip.text}</span>
      {tip.keyHint && <kbd>{tip.keyHint}</kbd>}
    </div>
  );
}
