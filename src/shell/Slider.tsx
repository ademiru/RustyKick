import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { FramePreview } from "./FramePreview";

/**
 * Thin 3 px track with a white fill and a knob that appears on hover/drag.
 * `value` and `buffered` are 0..1. While dragging the slider shows the drag position;
 * `onCommit` fires on release (seek), `onInput` on every move (volume).
 */
export function Slider({
  value,
  buffered,
  disabled,
  label,
  onInput,
  onCommit,
  format,
  previewTime,
  step = 0.05,
  className,
  wave,
  marks,
}: {
  value: number;
  buffered?: number;
  disabled?: boolean;
  label: string;
  onInput?: (v: number) => void;
  onCommit?: (v: number) => void;
  format?: (v: number) => string;
  previewTime?: (v: number) => number;
  step?: number;
  className?: string;
  /** Drawn on top of the line; gets the position being shown. */
  wave?: (shown: number) => ReactNode;
  /** Places worth noticing, 0..1. */
  marks?: readonly number[];
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  const at = (e: PointerEvent) => {
    const r = el.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const v = at(e);
    setDrag(v);
    onInput?.(v);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    const v = at(e);
    setHover(v);
    if (drag !== null) {
      setDrag(v);
      onInput?.(v);
    }
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (drag === null) return;
    const v = at(e);
    setDrag(null);
    onCommit?.(v);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    let v: number | null = null;
    // Shift moves a tenth of a step, for fine positioning.
    const by = e.shiftKey ? step / 10 : step;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") v = Math.min(1, value + by);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") v = Math.max(0, value - by);
    else if (e.key === "Home") v = 0;
    else if (e.key === "End") v = 1;
    if (v === null) return;
    e.preventDefault();
    e.stopPropagation();
    onInput?.(v);
    onCommit?.(v);
  };

  useEffect(() => {
    if (disabled) setDrag(null);
  }, [disabled]);

  const shown = drag ?? value;
  const style = {
    "--v": String(shown),
    "--b": String(Math.max(shown, buffered ?? 0)),
  } as CSSProperties;

  return (
    <div
      ref={el}
      className={`slider ${className ?? ""}`}
      style={style}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown * 100)}
      aria-valuetext={format ? format(shown) : undefined}
      aria-disabled={disabled}
      data-dragging={drag !== null ? "" : undefined}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => setHover(null)}
      onKeyDown={key}
    >
      {wave?.(shown)}
      <div className="slider-track">
        {buffered !== undefined && <div className="slider-buffer" />}
        <div className="slider-fill" />
      </div>
      {marks?.map((at) => <i key={at} className="slider-mark" style={{ left: `${at * 100}%` }} />)}
      <div className="slider-knob" />
      {format && !disabled && (drag ?? hover) !== null && (
        <div className="slider-bubble tnum" style={{ left: previewTime
          ? `clamp(40px, ${(drag ?? hover)! * 100}%, 100% - 40px)` : `${(drag ?? hover)! * 100}%` }}>
          {previewTime && <FramePreview time={previewTime((drag ?? hover)!)} />}
          {format((drag ?? hover)!)}
        </div>
      )}
    </div>
  );
}
