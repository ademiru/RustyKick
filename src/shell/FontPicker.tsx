import { useState } from "react";
import { api } from "../api/commands";
import { useQuery } from "../lib/query";
import { Icon } from "../ui/Icon";

/** Every font installed on this computer, each name written in its own letters. */
export function FontPicker({ value, onChange }: { value: string; onChange: (family: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const fonts = useQuery<string[]>(open ? "fonts" : null, api.fontFamilies, 10 * 60_000);
  const find = q.trim().toLocaleLowerCase("tr");
  const list = (fonts.data ?? []).filter((f) => f.toLocaleLowerCase("tr").includes(find));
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
          <span className="field-label">Yazı tipi</span>
        </div>
        <button type="button" className="filter font-current" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="font-name" style={value ? { fontFamily: `${JSON.stringify(value)}, var(--font)` } : undefined}>
            {value || "Uygulamanın yazı tipi"}
          </span>
          <Icon name="chevronDown" size={12} />
        </button>
      </div>
      {open && (
        <div className="font-box">
          <label className="tool-search">
            <Icon name="search" size={14} />
            <input autoFocus value={q} placeholder="Bilgisayarındaki yazı tiplerinde ara" spellCheck={false} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div className="font-list" role="radiogroup" aria-label="Yazı tipi">
            {!find && row("", "Uygulamanın yazı tipi")}
            {list.map((f) => row(f, f))}
            {fonts.error && <p className="field-hint">Yazı tipleri okunamadı</p>}
            {fonts.data && !list.length && <p className="field-hint">Bu adda yazı tipi yok</p>}
          </div>
        </div>
      )}
    </div>
  );
}
