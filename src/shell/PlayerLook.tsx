import { language, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { LOOK_KEYS, lookOf } from "../state/playerLook";
import { prefs, usePref, VIEW_DEFAULTS, type PlayerPart, type Prefs } from "../state/prefs";
import { toast } from "../state/toasts";
import { IconButton } from "../ui/common";
import { Chips, Field, Group } from "../ui/form";
import { Popover } from "../ui/Popover";
import { closePanel } from "./panels";
import { Choice, pct, Slide, Toggle } from "./settingFields";

const COLORS: [string, string][] = [
  ["accent", t("Theme color", "Tema rengi")],
  ["#ffffff", t("White", "Beyaz")],
  ["#ff3b4e", t("Red", "Kırmızı")],
  ["#3ea6ff", t("Blue", "Mavi")],
  ["#ffc53d", t("Yellow", "Sarı")],
  ["#b07cff", t("Purple", "Mor")],
];

function ColorField({ k, label }: { k: "barColor" | "playColor"; label: string }) {
  const value = usePref(k);
  const own = !COLORS.some(([c]) => c === value);
  return (
    <Field label={label}>
      <div className="swatches" role="group" aria-label={label}>
        {COLORS.map(([color, name]) => (
          <button key={color} type="button" aria-pressed={value === color} aria-label={name} data-tip={name}
            style={{ background: color === "accent" ? "var(--accent)" : color }} onClick={() => prefs.set({ [k]: color })} />
        ))}
        <label className="swatch-own" data-on={own ? "" : undefined} data-tip={t("Your own color", "Kendi rengin")} style={own ? { background: value } : undefined}>
          <input type="color" aria-label={t("Your own color", "Kendi rengin")} value={own ? value : "#53fc18"} onChange={(e) => prefs.set({ [k]: e.target.value })} />
        </label>
      </div>
    </Field>
  );
}

type Look = ReturnType<typeof lookOf>;
const PRESETS: [string, string, Partial<Look>][] = [
  ["kickflex", "KickFlex", {}],
  ["plain", t("Plain", "Sade"), { barLook: "bare", barThickness: 3, barColor: "#ffffff", playColor: "#ffffff", controlSize: 34, playerHidden: ["skip", "camera", "record"] }],
  ["clear", t("Clear glass", "Duru cam"), { glassTint: 0.1, glassBlur: 2 }],
  ["solid", t("Solid", "Mat"), { glassTint: 0.92, glassBlur: 0 }],
  ["big", t("Big", "Büyük"), { controlSize: 44, barThickness: 8, chatPulse: true, pulseHeight: 28 }],
];
const same = (a: Look, b: Look) => LOOK_KEYS.every((k) => (k === "playerHidden" ? [...a[k]].sort().join() === [...b[k]].sort().join() : a[k] === b[k]));

function change(patch: Partial<Look>, text: string) {
  const before = lookOf(prefs.get());
  prefs.set({ ...lookOf(VIEW_DEFAULTS), ...patch });
  toast(text, { label: t("Undo", "Geri al"), run: () => prefs.set(before) });
}

const PARTS: [PlayerPart, string][] = [
  ["delay", t("Live delay", "Canlı gecikmesi")],
  ["skip", t("10 s skip", "10 sn sarma")],
  ["camera", t("Screenshot", "Ekran görüntüsü")],
  ["record", t("Record, download", "Kayıt, indirme")],
  ["moments", t("Highlights", "Öne çıkan anlar")],
  ["podcast", t("Podcast mode", "Podcast modu")],
  ["chat", t("Chat", "Sohbet")],
  ["pip", t("Floating window", "Yüzen pencere")],
  ["theater", t("Theater", "Sinema")],
  ["title", t("Title in theater", "Sinemada başlık")],
];
const seconds = (v: number) => (language === "tr" ? `${String(v).replace(".", ",")} sn` : `${v} s`);

/** Every choice about how the player looks; the player itself is the preview. */
export function LookFields() {
  const s = useStore(prefs, (p: Prefs) => p);
  const now = lookOf(s);
  return (
    <>
      <Group title={t("Ready-made looks", "Hazır görünümler")}>
        <div className="pp-grid pp-presets" role="group" aria-label={t("Ready-made looks", "Hazır görünümler")}>
          {PRESETS.map(([id, name, patch]) => (
            <button key={id} type="button" aria-pressed={same(now, { ...lookOf(VIEW_DEFAULTS), ...patch })}
              onClick={() => change(patch, t(`Player look: ${name}`, `Oynatıcı görünümü: ${name}`))}>{name}</button>
          ))}
        </div>
      </Group>
      <Group title={t("Timeline", "Zaman çizgisi")}>
        <Toggle k="timelineOpen" label={t("Show the timeline", "Zaman çizgisini göster")} />
        {s.timelineOpen && (
          <>
            <Choice k="barPlace" label={t("Place", "Yeri")} options={[["top", t("Above buttons", "Düğmelerin üstü")], ["bottom", t("Below", "Altı")]]} />
            <Choice k="barLook" label={t("Look", "Görünüş")} options={[["island", t("Glass island", "Cam ada")], ["bare", t("Bare line", "Yalın çizgi")]]} />
            <Slide k="barThickness" label={t("Thickness", "Kalınlık")} min={2} max={12} />
            <ColorField k="barColor" label={t("Color", "Renk")} />
          </>
        )}
      </Group>
      {s.timelineOpen && (
        <Group title={t("Chat pulse", "Sohbet nabzı")}>
          <Toggle k="chatPulse" label={t("Wave where chat got busy", "Sohbet hareketlenince dalga")}
            hint={t("On live streams. Click a peak to go back to it.", "Canlı yayında. Bir tepeye tıklayıp o ana dönebilirsin.")} />
          {s.chatPulse && (
            <>
              <Choice k="pulseShape" label={t("Shape", "Biçim")} options={[["wave", t("Wave", "Dalga")], ["line", t("Line", "Çizgi")], ["bars", t("Bars", "Çubuk")]]} />
              <Slide k="pulseHeight" label={t("Height", "Yükseklik")} min={10} max={40} step={2} />
            </>
          )}
        </Group>
      )}
      <Group title={t("Buttons", "Düğmeler")}>
        <Slide k="controlSize" label={t("Button size", "Düğme boyu")} min={30} max={48} step={2} />
        <ColorField k="playColor" label={t("Play button", "Oynat düğmesi")} />
        <Field stack label={t("Shown", "Görünenler")}>
          <Chips label={t("Shown", "Görünenler")} values={PARTS.map(([id]) => id).filter((id) => !s.playerHidden.includes(id))} options={PARTS}
            onChange={(shown) => prefs.set({ playerHidden: PARTS.map(([id]) => id).filter((id) => !shown.includes(id)) })} />
        </Field>
      </Group>
      <Group title={t("Glass", "Cam")}>
        <Slide k="glassTint" label={t("Darkness", "Koyuluk")} min={0} max={0.95} step={0.05} format={pct} />
        <Slide k="glassBlur" label={t("Blur", "Bulanıklık")} min={0} max={24} />
        <Slide k="controlsHide" label={t("Hide after", "Gizlenme süresi")} min={1} max={10} step={0.5} format={seconds} />
      </Group>
    </>
  );
}

export function PlayerLookPanel({ anchor }: { anchor: DOMRect }) {
  return (
    <Popover anchor={anchor} onClose={closePanel} className="player-panel" align="center" maxHeight={Math.min(640, Math.max(400, anchor.top - 18))} label={t("Customize player", "Oynatıcıyı özelleştir")}>
      <header className="panel-head">
        <h2>{t("Customize player", "Oynatıcıyı özelleştir")}</h2>
        <button type="button" className="link" onClick={() => change({}, t("Player look is back to default", "Oynatıcı görünümü varsayılana döndü"))}>{t("Reset", "Sıfırla")}</button>
        <IconButton variant="glyph" icon="close" tip={t("Close", "Kapat")} tipKey="Esc" onClick={closePanel} />
      </header>
      <div className="pp-body"><LookFields /></div>
    </Popover>
  );
}
