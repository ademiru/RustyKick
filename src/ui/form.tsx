import { createContext, useContext, useState, type ReactNode } from "react";
import { locale, t } from "../lib/i18n";
import { Slider } from "../shell/Slider";
import { Icon } from "./Icon";

/** What the viewer looks for in a list of settings, in lower case; empty shows everything. */
export const FieldSearch = createContext("");
const matches = (text: string, find: string) => text.toLocaleLowerCase(locale).includes(find);

/** Settings that belong together. Its own name finds all of them. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  const find = useContext(FieldSearch);
  return (
    <section className="set-group">
      <h3>{title}</h3>
      <div><FieldSearch.Provider value={find && matches(title, find) ? "" : find}>{children}</FieldSearch.Provider></div>
    </section>
  );
}

/** One setting: name, optional one-line explanation, control on the right. */
export function Field({ label, hint, children, stack }: { label: string; hint?: string; children: ReactNode; stack?: boolean }) {
  const find = useContext(FieldSearch);
  if (find && !matches(`${label} ${hint ?? ""}`, find)) return null;
  return (
    <div className="field" data-stack={stack ? "" : undefined}>
      <div className="field-text">
        <span className="field-label">{label}</span>
        {hint && <span className="field-hint">{hint}</span>}
      </div>
      <div className="field-control">{children}</div>
    </div>
  );
}

export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={v === value}
          tabIndex={v === value ? 0 : -1}
          onKeyDown={(e) => {
            if (e.altKey || e.ctrlKey || e.metaKey) return;
            const buttons = e.currentTarget.parentElement!.children;
            const index = options.findIndex(([id]) => id === v);
            let next: number;
            switch (e.key) {
              case "ArrowRight": case "ArrowDown": next = (index + 1) % options.length; break;
              case "ArrowLeft": case "ArrowUp": next = (index + options.length - 1) % options.length; break;
              case "Home": next = 0; break;
              case "End": next = options.length - 1; break;
              default: return;
            }
            e.preventDefault();
            (buttons[next] as HTMLButtonElement).focus();
            onChange(options[next][0]);
          }}
          data-active={v === value ? "" : undefined}
          onClick={() => onChange(v)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function Range({
  value,
  min,
  max,
  step,
  format,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  label: string;
  onChange: (v: number) => void;
}) {
  const real = (v: number) => Math.round((min + v * (max - min)) / step) * step;
  return (
    <div className="range">
      <Slider
        label={label}
        className="slider-knobbed"
        value={(value - min) / (max - min)}
        step={step / (max - min)}
        onInput={(v) => onChange(Number(real(v).toFixed(3)))}
      />
      <span className="range-value tnum">{format(value)}</span>
    </div>
  );
}

/** Any number of choices from a short list. */
export function Chips<T extends string | number>({ values, options, label, onChange, max = Infinity }: {
  values: readonly T[];
  options: readonly (readonly [T, string])[];
  label: string;
  onChange: (v: T[]) => void;
  /** Picking one more drops the earliest pick. */
  max?: number;
}) {
  return (
    <div className="pick-chips" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={values.includes(v)} data-value={v}
          onClick={() => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v].slice(-max))}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Editable list of short words. Enter or a comma adds one. */
export function WordList({
  values,
  placeholder,
  onChange,
  lower,
}: {
  values: string[];
  placeholder: string;
  onChange: (v: string[]) => void;
  lower?: boolean;
}) {
  const [text, setText] = useState("");
  const add = () => {
    const next = text
      .split(",")
      .map((w) => w.trim().replace(/^@/, ""))
      .map((w) => (lower ? w.toLowerCase() : w))
      .filter((w) => w && !values.some((v) => v.toLowerCase() === w.toLowerCase()));
    if (next.length) onChange([...values, ...next].slice(0, 200));
    setText("");
  };
  return (
    <div className="words">
      {values.map((v) => (
        <span key={v} className="word">
          {v}
          <button type="button" aria-label={t(`Remove ${v}`, `${v} sil`)} onClick={() => onChange(values.filter((x) => x !== v))}>
            <Icon name="x" size={10} />
          </button>
        </span>
      ))}
      <input
        value={text}
        placeholder={placeholder}
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          } else if (e.key === "Backspace" && !text && values.length) onChange(values.slice(0, -1));
        }}
      />
    </div>
  );
}
