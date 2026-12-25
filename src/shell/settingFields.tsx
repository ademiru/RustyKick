import { language, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { picture } from "../state/player";
import { CHAT_DEFAULTS, prefs, VIEW_DEFAULTS, type Prefs } from "../state/prefs";
import { Field, Range, Segmented, Switch } from "../ui/form";

export const DEFAULTS = { ...VIEW_DEFAULTS, ...CHAT_DEFAULTS };
export type Setting = keyof typeof DEFAULTS;
type OfType<T> = { [K in Setting]: Prefs[K] extends T ? K : never }[Setting];

export const pct = (v: number) => language === "tr" ? `%${Math.round(v * 100)}` : `${Math.round(v * 100)}%`;
export const px = (v: number) => `${v} px`;

// One line per setting; each reads and writes its own preference.

export function Toggle({ k, label, hint }: { k: OfType<boolean>; label: string; hint?: string }) {
  const on = useStore(prefs, (s) => s[k]);
  return (
    <Field label={label} hint={hint}>
      <Switch on={on} label={label} onChange={(v) => prefs.set({ [k]: v })} />
    </Field>
  );
}

export function Choice<K extends OfType<string | number>>({ k, label, hint, options, stack }: {
  k: K; label: string; hint?: string; stack?: boolean; options: readonly (readonly [Prefs[K] & (string | number), string])[];
}) {
  const value = useStore(prefs, (s) => s[k]) as Prefs[K] & (string | number);
  return (
    <Field label={label} hint={hint} stack={stack}>
      <Segmented label={label} value={value} options={options} onChange={(v) => prefs.set({ [k]: v })} />
    </Field>
  );
}

export function Slide({ k, label, hint, min, max, step = 1, format = px, unset }: {
  k: OfType<number>; label: string; hint?: string; min: number; max: number; step?: number; format?: (v: number) => string;
  /** Shown while the setting is 0, which means "automatic". */
  unset?: number;
}) {
  const value = useStore(prefs, (s) => s[k]);
  return (
    <Field label={label} hint={hint}>
      <Range label={label} value={value || (unset ?? 0)} min={min} max={max} step={step} format={format} onChange={(v) => prefs.set({ [k]: v })} />
    </Field>
  );
}

export function LatencyField({ hint, stack }: { hint?: string; stack?: boolean }) {
  return (
    <Choice k="latency" stack={stack} label={t("Live latency", "Canlı gecikmesi")} hint={hint}
      options={[["low", t("Lowest", "En az")], ["balanced", t("Balanced", "Dengeli")], ["stable", t("Stable", "Kararlı")]]} />
  );
}

export function FitField() {
  return <Choice k="fit" label={t("Video fit", "Görüntü oranı")} options={[["contain", t("Fit", "Sığdır")], ["cover", t("Fill", "Doldur")]]} />;
}

/** Brightness and the like: they last until the app closes. */
export function PictureFields() {
  const pic = useStore(picture, (s) => s);
  return (
    <>
      {([
        ["brightness", t("Brightness", "Parlaklık")],
        ["contrast", t("Contrast", "Kontrast")],
        ["saturation", t("Saturation", "Doygunluk")],
      ] as const).map(([k, label]) => (
        <Field key={k} label={label}>
          <Range label={label} value={pic[k]} min={0.5} max={1.5} step={0.05} format={pct} onChange={(v) => picture.set({ [k]: v })} />
        </Field>
      ))}
      {([["flipX", t("Flip horizontally", "Yatay çevir")], ["flipY", t("Flip vertically", "Dikey çevir")]] as const).map(([k, label]) => (
        <Field key={k} label={label}><Switch label={label} on={pic[k]} onChange={(on) => picture.set({ [k]: on })} /></Field>
      ))}
    </>
  );
}
