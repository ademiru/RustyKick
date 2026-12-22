import { useEffect, useRef } from "react";
import { t } from "../lib/i18n";
import { Icon } from "./Icon";

/** Rows stay mounted in their original order until pointer-up, including in scrollable lists. */
export function ReorderHandle({ name, index, count, move }: {
  name: string; index: number; count: number; move: (to: number) => void;
}) {
  const cleanup = useRef<() => void>(undefined);
  useEffect(() => () => cleanup.current?.(), [index, count]);
  const label = t(`Move ${name}`, `${name} sırasını değiştir`);
  return <button type="button" className="reorder-grip" aria-label={label} data-tip={label} data-tip-key="↑ ↓"
    onKeyDown={e => {
      if (e.altKey || e.ctrlKey || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      const to = index + (e.key === "ArrowUp" ? -1 : 1);
      if (to >= 0 && to < count) move(to);
    }}
    onPointerDown={e => {
      if (e.button !== 0 || !e.isPrimary) return;
      const row = e.currentTarget.closest<HTMLElement>("[data-sort-row]")!;
      const list = row.parentElement!;
      let target: HTMLElement | null = null;
      const track = (event: PointerEvent) => {
        if (event.pointerId !== e.pointerId) return;
        const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-sort-row]");
        target?.removeAttribute("data-drop");
        target = hit?.parentElement === list && hit !== row ? hit : null;
        if (target) target.dataset.drop = Number(target.dataset.sortRow) < index ? "before" : "after";
      };
      const cancel = () => {
        target?.removeAttribute("data-drop");
        window.removeEventListener("pointermove", track);
        window.removeEventListener("pointerup", release);
        window.removeEventListener("pointercancel", cancel);
        window.removeEventListener("blur", cancel);
        cleanup.current = undefined;
      };
      const release = (event: PointerEvent) => {
        if (event.pointerId !== e.pointerId) return;
        track(event);
        cancel();
        if (target) move(Number(target.dataset.sortRow));
      };
      cleanup.current = cancel;
      window.addEventListener("pointermove", track);
      window.addEventListener("pointerup", release);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("blur", cancel);
    }}><Icon name="sort" /></button>;
}
