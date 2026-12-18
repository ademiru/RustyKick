import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { fmtInt, LANGUAGES } from "../lib/format";
import { useStore } from "../lib/store";
import { useMe } from "../state/auth";
import { IconButton } from "../ui/common";
import { Field, Segmented, Switch, WordList } from "../ui/form";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { BUCKETS, countActive, positionOf, ranged, STOPS, type Age, type Follow, type Mature, type Sort, type StreamFilters } from "./filters";
import { browse, clearFilters, removeSaved, saveFilters, setFilters } from "./state";
import type { Streams } from "./useStreams";

export function SearchInput({ value, placeholder, onChange }: { value: string; placeholder: string; onChange: (v: string) => void }) {
  return (
    <label className="filter-search">
      <Icon name="search" size={14} />
      <input value={value} placeholder={placeholder} spellCheck={false} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button type="button" aria-label="Aramayı temizle" onClick={() => onChange("")}>
          <Icon name="x" size={12} />
        </button>
      )}
    </label>
  );
}

const PRESETS: readonly (readonly [string, number, number])[] = [
  ["Küçük", 0, 50],
  ["Orta", 50, 500],
  ["Büyük", 500, 5000],
  ["Dev", 5000, 0],
];

const rangeText = ({ min, max }: { min: number; max: number }) =>
  max === 0 ? `${fmtInt(min)}+` : min === 0 ? `en çok ${fmtInt(max)}` : `${fmtInt(min)}–${fmtInt(max)}`;

/** Types freely, applies on Enter or when leaving the field. */
function CountInput({ label, value, empty, onCommit }: { label: string; value: number; empty: string; onCommit: (v: number) => void }) {
  const [text, setText] = useState(value ? String(value) : "");
  useEffect(() => setText(value ? String(value) : ""), [value]);
  const commit = () => onCommit(Math.min(9_999_999, Number(text) || 0));
  return (
    <label className="count-input">
      <span>{label}</span>
      <input
        className="tnum"
        inputMode="numeric"
        value={text}
        placeholder={empty}
        onChange={(e) => setText(e.target.value.replace(/\D/g, ""))}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
    </label>
  );
}

/** Distribution of the streams read so far, with two handles choosing the range. */
function RangeChart({ filters, buckets }: { filters: StreamFilters; buckets: number[] }) {
  const el = useRef<HTMLDivElement>(null);
  const from = positionOf(filters.min);
  const to = filters.max === 0 ? BUCKETS : positionOf(filters.max);
  const peak = Math.max(1, ...buckets);

  const set = (side: "min" | "max", pos: number) => {
    const f = browse.get().streamFilters;
    if (side === "min") {
      const cap = f.max === 0 ? BUCKETS - 1 : Math.ceil(positionOf(f.max)) - 1;
      setFilters({ min: STOPS[Math.max(0, Math.min(cap, pos))] });
    } else {
      const i = Math.max(Math.floor(positionOf(f.min)) + 1, pos);
      setFilters({ max: i >= BUCKETS ? 0 : STOPS[i] });
    }
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !el.current) return;
    const box = el.current;
    const at = (x: number) => {
      const r = box.getBoundingClientRect();
      return Math.min(BUCKETS, Math.max(0, ((x - r.left) / r.width) * BUCKETS));
    };
    const start = at(e.clientX);
    const side = Math.abs(start - from) < Math.abs(start - to) || start < from ? "min" : "max";
    box.setPointerCapture(e.pointerId);
    set(side, Math.round(start));
    const move = (ev: globalThis.PointerEvent) => set(side, Math.round(at(ev.clientX)));
    box.addEventListener("pointermove", move);
    box.addEventListener("lostpointercapture", () => box.removeEventListener("pointermove", move), { once: true });
  };
  const handle = (side: "min" | "max", pos: number, text: string) => (
    <div
      className="rc-handle"
      role="slider"
      tabIndex={0}
      aria-label={side === "min" ? "En az izleyici" : "En çok izleyici"}
      aria-valuemin={0}
      aria-valuemax={BUCKETS}
      aria-valuenow={pos}
      aria-valuetext={text}
      style={{ left: `${(pos / BUCKETS) * 100}%` }}
      onKeyDown={(e) => {
        const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        e.stopPropagation();
        set(side, d > 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1);
      }}
    />
  );
  return (
    <div ref={el} className="rc" onPointerDown={down}>
      <div className="rc-bars">
        {buckets.map((n, i) => {
          const next = STOPS[i + 1];
          return (
            <span
              key={i}
              data-in={i + 1 > from && i < to ? "" : undefined}
              data-tip={`${next ? `${fmtInt(STOPS[i])}–${fmtInt(next - 1)}` : `${fmtInt(STOPS[i])}+`} izleyici: ${n} yayın`}
            >
              <i style={{ transform: `scaleY(${n ? Math.max(0.05, n / peak) : 0})` }} />
            </span>
          );
        })}
      </div>
      <div className="rc-track">
        <div className="rc-fill" style={{ left: `${(from / BUCKETS) * 100}%`, right: `${(1 - to / BUCKETS) * 100}%` }} />
        {handle("min", from, fmtInt(filters.min))}
        {handle("max", to, filters.max ? fmtInt(filters.max) : "sınırsız")}
      </div>
    </div>
  );
}

function ViewersPanel({ f, result }: { f: StreamFilters; result: Streams }) {
  return (
    <>
      <RangeChart filters={f} buckets={result.buckets} />
      <div className="count-inputs">
        <CountInput label="En az" value={f.min} empty="0" onCommit={(min) => setFilters({ min, max: f.max && f.max < min ? 0 : f.max })} />
        <CountInput label="En çok" value={f.max} empty="Sınırsız" onCommit={(max) => setFilters({ max, min: max && max < f.min ? 0 : f.min })} />
      </div>
      <div className="preset-row">
        {PRESETS.map(([name, min, max]) => {
          const on = f.min === min && f.max === max;
          return (
            <button key={name} type="button" className="filter" data-on={on ? "" : undefined} aria-pressed={on} onClick={() => setFilters(on ? { min: 0, max: 0 } : { min, max })}>
              {name}
              <span className="field-hint tnum">{rangeText({ min, max })}</span>
            </button>
          );
        })}
      </div>
      <Field label="Ortalamaya göre" hint="Kick ortalama vermiyor. Kicik’in gördüğü sayıların ortalaması kullanılır ve uygulamayı kullandıkça netleşir.">
        <Switch label="Ortalamaya göre" on={f.average} onChange={(average) => setFilters({ average })} />
      </Field>
      {!result.complete && <p className="field-hint tnum">Grafik şu ana kadar okunan {fmtInt(result.read)} yayını gösteriyor.</p>}
    </>
  );
}

function LanguagePanel({ f }: { f: StreamFilters }) {
  return (
    <div className="checks checks-2">
      {Object.entries(LANGUAGES).map(([code, name]) => {
        const on = f.langs.includes(code);
        return (
          <button
            key={code}
            type="button"
            role="checkbox"
            aria-checked={on}
            className="check"
            onClick={() => setFilters({ langs: on ? f.langs.filter((l) => l !== code) : [...f.langs, code] })}
          >
            <span className="check-box">{on && <Icon name="check" size={12} />}</span>
            {name}
          </button>
        );
      })}
    </div>
  );
}

const AGES: readonly (readonly [Age, string])[] = [
  ["any", "Hepsi"],
  ["fresh", "1 saatten yeni"],
  ["mid", "1–4 saat"],
  ["long", "4 saatten uzun"],
];
const MATURE: readonly (readonly [Mature, string])[] = [
  ["any", "Göster"],
  ["hide", "Gizle"],
  ["only", "Yalnızca"],
];
const FOLLOW: readonly (readonly [Follow, string])[] = [
  ["any", "Hepsi"],
  ["only", "Takip ettiklerim"],
  ["new", "Etmediklerim"],
];
const SORTS: readonly (readonly [Sort, string])[] = [
  ["viewers", "En çok izlenen"],
  ["fewest", "En az izlenen"],
  ["newest", "Yeni başlayan"],
  ["longest", "En uzun süredir yayında"],
];
const nameOf = <T extends string>(list: readonly (readonly [T, string])[], v: T) => list.find(([k]) => k === v)![1];

function Choices<T extends string>({ value, options, onChange }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className="checks" role="radiogroup">
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} className="check" onClick={() => onChange(v)}>
          <span className="check-mark">{v === value && <Icon name="check" size={12} />}</span>
          {text}
        </button>
      ))}
    </div>
  );
}

function ContentPanel({ f }: { f: StreamFilters }) {
  const me = useMe();
  return (
    <>
      {me && (
        <Field label="Takip" stack>
          <Segmented label="Takip" value={f.follow} options={FOLLOW} onChange={(follow) => setFilters({ follow })} />
        </Field>
      )}
      <Field label="Yetişkin içerik" stack>
        <Segmented label="Yetişkin içerik" value={f.mature} options={MATURE} onChange={(mature) => setFilters({ mature })} />
      </Field>
      <Field label="Başlıkta bunlardan biri geçsin" stack>
        <WordList values={f.words} placeholder="Kelime ekle" onChange={(words) => setFilters({ words })} />
      </Field>
      <Field label="Başlıkta bunlar geçmesin" stack>
        <WordList values={f.without} placeholder="Kelime ekle" onChange={(without) => setFilters({ without })} />
      </Field>
    </>
  );
}

function SavedPanel({ onPick }: { onPick: () => void }) {
  const saved = useStore(browse, (s) => s.savedFilters);
  const active = useStore(browse, (s) => countActive(s.streamFilters) > 0 || s.streamFilters.sort !== "viewers");
  const [name, setName] = useState("");
  return (
    <>
      {saved.length === 0 && <p className="field-hint">Sık kullandığın filtreleri adlandırıp burada saklayabilirsin.</p>}
      {saved.map((s) => (
        <div key={s.name} className="saved">
          <button
            type="button"
            className="check"
            onClick={() => {
              browse.set({ streamFilters: s.filters });
              onPick();
            }}
          >
            {s.name}
          </button>
          <IconButton variant="glyph" icon="x" tip="Sil" onClick={() => removeSaved(s.name)} />
        </div>
      ))}
      {active && (
        <form
          className="save-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            saveFilters(name.trim());
            setName("");
          }}
        >
          <input value={name} maxLength={32} placeholder="Şu anki filtrelere ad ver" spellCheck={false} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="btn btn-secondary" disabled={!name.trim()}>
            Kaydet
          </button>
        </form>
      )}
    </>
  );
}

type PanelId = "viewers" | "langs" | "age" | "content" | "sort" | "saved";
const WIDE: PanelId[] = ["viewers", "content"];

export function FilterBar({ query, onQuery, result }: { query: string; onQuery: (q: string) => void; result: Streams }) {
  const f = useStore(browse, (s) => s.streamFilters);
  const view = useStore(browse, (s) => s.browseView);
  const [open, setOpen] = useState<{ id: PanelId; el: HTMLElement } | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const n = countActive(f);
  const content = Number(f.follow !== "any") + Number(f.mature !== "any") + Number(f.words.length > 0) + Number(f.without.length > 0);

  const button = (id: PanelId, text: string, on: boolean) => (
    <button
      type="button"
      className="filter"
      data-on={on ? "" : undefined}
      aria-haspopup="dialog"
      aria-expanded={open?.id === id}
      onClick={(e) => setOpen(open?.id === id ? null : { id, el: e.currentTarget })}
    >
      {text}
      <Icon name="chevronDown" size={12} />
    </button>
  );

  return (
    <div className="filterbar" data-sticky="">
      <SearchInput value={query} placeholder="Başlık ya da kanal" onChange={onQuery} />
      {button("viewers", ranged(f) ? `${f.average ? "Ortalama" : "İzleyici"}: ${rangeText(f)}` : "İzleyici", ranged(f))}
      {button(
        "langs",
        f.langs.length === 0 ? "Dil" : f.langs.length <= 2 ? f.langs.map((l) => LANGUAGES[l] ?? l).join(", ") : `${f.langs.length} dil`,
        f.langs.length > 0,
      )}
      {button("age", f.age === "any" ? "Süre" : nameOf(AGES, f.age), f.age !== "any")}
      {button("content", content ? `İçerik: ${content}` : "İçerik", content > 0)}
      {(n > 0 || query) && (
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => {
            clearFilters();
            onQuery("");
          }}
        >
          Temizle
        </button>
      )}
      <span className="filterbar-fill" />
      <span className="field-hint tnum" role="status">
        {result.read > 0 &&
          `${fmtInt(result.matched)}${result.complete ? "" : "+"} yayın${result.matched < result.read ? ` · ${fmtInt(result.read)} içinden` : ""}${result.loading ? " · aranıyor" : ""}`}
      </span>
      {button("sort", nameOf(SORTS, f.sort), false)}
      {button("saved", "Kayıtlı", false)}
      <IconButton
        variant="glyph"
        icon={view === "grid" ? "list" : "grid"}
        tip={view === "grid" ? "Liste görünümü" : "Kutu görünümü"}
        onClick={() => browse.set({ browseView: view === "grid" ? "list" : "grid" })}
      />
      {open && (
        <Popover
          key={open.id}
          anchor={open.el}
          side="bottom"
          onClose={close}
          label="Filtre"
          className={`filter-pop ${WIDE.includes(open.id) ? "filter-pop-wide" : ""}`}
        >
          {open.id === "viewers" && <ViewersPanel f={f} result={result} />}
          {open.id === "langs" && <LanguagePanel f={f} />}
          {open.id === "age" && <Choices value={f.age} options={AGES} onChange={(age) => setFilters({ age })} />}
          {open.id === "content" && <ContentPanel f={f} />}
          {open.id === "sort" && (
            <Choices
              value={f.sort}
              options={SORTS}
              onChange={(sort) => {
                setFilters({ sort });
                close();
              }}
            />
          )}
          {open.id === "saved" && <SavedPanel onPick={close} />}
        </Popover>
      )}
    </div>
  );
}
