import { useState } from "react";
import { api } from "../api/commands";
import { locale, t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { Icon } from "../ui/Icon";

const fontLabel = t("Font", "Yazı tipi");
const appFont = t("App font", "Uygulamanın yazı tipi");

/** Every font installed on this computer, each name written in its own letters. */
export function FontPicker({ value, onChange }: { value: string; onChange: (family: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const fonts = useQuery<string[]>(open ? "fonts" : null, api.fontFamilies, 10 * 60_000);
  const find = q.trim().toLocaleLowerCase(locale);
  const families = fonts.data ?? [];
  const list = find ? families.filter((f) => f.toLocaleLowerCase(locale).includes(find)) : families;
  const row = (family: string, name: string) => (
    <button
      key={family}
      type="button"
      role="radio"
      aria-checked={family === value}
      className="check font-row"
      style={family ? { fontFamily: `${JSON.stringify(family)}, var(--font)` } : undefined}
      onClick={() => onChange(family)}
    >
      <span className="check-mark">{family === value && <Icon name="check" size={12} />}</span>
      <span className="font-name">{name}</span>
    </button>
  );
  return (
    <div className="font-picker">
      <div className="field">
        <div className="field-text">
          <span className="field-label">{fontLabel}</span>
        </div>
        <button type="button" className="filter font-current" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="font-name" style={value ? { fontFamily: `${JSON.stringify(value)}, var(--font)` } : undefined}>
            {value || appFont}
          </span>
          <Icon name="chevronDown" size={12} />
        </button>
      </div>
      {open && (
        <div className="font-box">
          <label className="tool-search">
            <Icon name="search" size={14} />
            <input
              autoFocus
              value={q}
              placeholder={t("Search installed fonts", "Bilgisayarındaki yazı tiplerinde ara")}
              spellCheck={false}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <div className="font-list" role="radiogroup" aria-label={fontLabel}>
            {!find && row("", appFont)}
            {list.map((f) => row(f, f))}
            {fonts.error && <p className="field-hint">{t("Couldn’t load fonts", "Yazı tipleri okunamadı")}</p>}
            {fonts.data && !list.length && <p className="field-hint">{t("No matching fonts", "Bu adda yazı tipi yok")}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
