import { useState } from "react";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { usePref } from "../state/prefs";
import { setLevel, setPodcast, setSpeed, usePlayer } from "../state/player";
import { sleepIn, sleepTimer } from "../state/sleepTimer";
import { IconButton, useNow } from "../ui/common";
import { Field, Group, Segmented, Switch } from "../ui/form";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { closePanel, panels } from "./panels";
import { fmtSpeed } from "./playbackFormat";
import { FitField, LatencyField, PictureFields, Toggle } from "./settingFields";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

/** A grid of single choices, for lists too long for one segmented row. */
function Grid<T extends number>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className="pp-grid tnum" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  );
}

function Sleep() {
  const { until, minutes } = useStore(sleepTimer, (s) => s);
  const now = useNow(30_000);
  const left = until ? Math.max(1, Math.ceil((until - Math.max(now, Date.now())) / 60_000)) : 0;
  const label = t("Sleep timer", "Uyku zamanlayıcısı");
  return (
    <Field stack label={label} hint={left ? t(`Pauses in ${left} min`, `${left} dk sonra duraklatır`) : t("Pauses playback after a while.", "Bir süre sonra oynatmayı duraklatır.")}>
      <Segmented label={label} value={minutes} onChange={sleepIn}
        options={[[0, t("Off", "Kapalı")], [15, t("15 min", "15 dk")], [30, t("30 min", "30 dk")], [60, t("1 h", "1 sa")], [120, t("2 h", "2 sa")]]} />
    </Field>
  );
}

/** Everything about the picture that is playing, one press away from it. */
export function PlayerPanel({ anchor }: { anchor: DOMRect }) {
  const live = usePlayer((s) => s.source?.kind === "live");
  const levels = usePlayer((s) => s.levels);
  const level = usePlayer((s) => s.level);
  const activeLevel = usePlayer((s) => s.activeLevel);
  const speed = usePlayer((s) => s.speed);
  const podcast = usePref("podcast");
  const [more, setMore] = useState(false);
  const now = levels.find((l) => l.index === activeLevel)?.label;
  const quality = t("Quality", "Kalite");
  const rate = t("Speed", "Hız");
  return (
    <Popover anchor={anchor} onClose={closePanel} className="player-panel" align="center" maxHeight={Math.min(640, Math.max(400, anchor.top - 18))} label={t("Player", "Oynatıcı")}>
      <header className="panel-head">
        <h2>{t("Player", "Oynatıcı")}</h2>
        <button type="button" className="link" onClick={() => panels.set({ open: { type: "settings", tab: "player", anchor } })}>{t("All settings", "Tüm ayarlar")}</button>
        <IconButton variant="glyph" icon="close" tip={t("Close", "Kapat")} tipKey="Esc" onClick={closePanel} />
      </header>
      <div className="pp-body">
        <button type="button" className="pp-look" onClick={() => panels.set({ open: { type: "playerLook", anchor } })}>
          <Icon name="sliders" size={16} />{t("Customize player", "Oynatıcıyı özelleştir")}<Icon name="chevronRight" size={14} />
        </button>
        {!podcast && levels.length > 0 && (
          <Group title={level === -1 && now ? `${quality} · ${now}` : quality}>
            <Grid label={quality} value={level} onChange={setLevel}
              options={[[-1, t("Auto", "Otomatik")] as const, ...levels.map((l) => [l.index, l.label] as const)]} />
          </Group>
        )}
        {!live && (
          <Group title={rate}>
            <Grid label={rate} value={speed} onChange={setSpeed} options={SPEEDS.map((v) => [v, v === 1 ? "Normal" : fmtSpeed(v)] as const)} />
          </Group>
        )}
        <Group title={t("Playback", "Oynatma")}>
          <Field label={t("Podcast mode", "Podcast modu")} hint={t("Sound only; uses far less data.", "Yalnızca ses; çok daha az internet kullanır.")}>
            <Switch on={podcast} label={t("Podcast mode", "Podcast modu")} onChange={setPodcast} />
          </Field>
          {live && <LatencyField stack hint={t("Pick Stable if it stutters.", "Takılıyorsa Kararlı seç.")} />}
          <Sleep />
          <Toggle k="statsOpen" label={t("Stream stats", "Yayın istatistikleri")} />
        </Group>
        <Group title={t("Picture", "Görüntü")}>
          <FitField />
          <Toggle k="ambientLight" label={t("Ambient light", "Ortam aydınlatması")} />
          <button type="button" className="pp-more" aria-expanded={more} onClick={() => setMore(!more)}>
            {t("Brightness, contrast, flip", "Parlaklık, kontrast, çevirme")}<Icon name="chevronDown" size={14} />
          </button>
          {more && <PictureFields />}
        </Group>
      </div>
    </Popover>
  );
}
