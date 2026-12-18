import { useEffect, useState } from "react";
import { fmtClock, uptime } from "../lib/format";
import { useStore } from "../lib/store";
import { chat } from "../state/chat";
import { copyScreenshot, download, recordingOf, saveScreenshot, toggleRecording, useGrabs } from "../state/grabs";
import {
  clock,
  goLive,
  liveLatency,
  seekBy,
  seekTo,
  setFullscreen,
  setLevel,
  setSpeed,
  setTheater,
  setVolume,
  toggleMute,
  togglePlay,
  usePlayer,
  video,
} from "../state/player";
import { prefs } from "../state/prefs";
import { toggleChat, useChatShown, useCinema } from "../state/view";
import { IconButton, LiveDot, useNow } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openMenu, type MenuItem } from "../ui/Menu";
import { openGrabs, openSettings } from "./panels";
import { Slider } from "./Slider";

// The same controls appear in the player bar and over the video.

/** Media time that advances per frame while playing, without re-rendering the whole bar. */
function useFrameTime(active: boolean) {
  const [t, setT] = useState(() => video.currentTime);
  const clockT = useStore(clock, (c) => c.t);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const loop = () => {
      setT(video.currentTime);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return active ? t : clockT;
}

export function PlayButtons() {
  const intent = usePlayer((s) => s.intent);
  const phase = usePlayer((s) => s.phase);
  const idle = usePlayer((s) => !s.source);
  const label = intent ? "Duraklat" : phase === "ended" ? "Tekrar oynat" : phase === "error" ? "Tekrar dene" : "Oynat";
  return (
    <>
      <IconButton variant="glyph" icon="back10" tip="10 sn geri" tipKey="←" disabled={idle} onClick={() => seekBy(-10)} />
      <button
        type="button"
        className="play-btn"
        disabled={idle}
        data-tip={label}
        data-tip-key="Space"
        aria-label={label}
        onClick={togglePlay}
      >
        <Icon name={intent ? "pause" : "play"} size={18} />
      </button>
      <IconButton variant="glyph" icon="fwd10" tip="10 sn ileri" tipKey="→" disabled={idle} onClick={() => seekBy(10)} />
    </>
  );
}

export function Progress() {
  const source = usePlayer((s) => s.source);
  const playing = usePlayer((s) => s.phase === "playing");
  const behind = usePlayer((s) => s.behindLive);
  const dur = usePlayer((s) => s.duration) || 0;
  const { buffered, start, edge } = useStore(clock, (c) => c);
  const live = source?.kind === "live";
  // At the live edge the bar is simply full; no need to follow every frame.
  const t = useFrameTime(playing && (!live || behind));

  if (live) {
    const span = Math.max(1, edge - start);
    const at = behind ? Math.min(1, Math.max(0, (t - start) / span)) : 1;
    return (
      <div className="pb-progress">
        <Uptime since={source.live.startedAt} />
        <Slider
          label="Canlı yayın konumu"
          className="slider-knobbed"
          value={at}
          buffered={1}
          disabled={edge - start < 3}
          format={(v) => (v > 0.98 ? "Canlı" : `-${fmtClock((1 - v) * span)}`)}
          onCommit={(v) => seekTo(start + v * span)}
        />
        <LiveButton />
      </div>
    );
  }
  const idle = !source;
  return (
    <div className="pb-progress">
      <span className="pb-time tnum">{fmtClock(idle ? 0 : t)}</span>
      <Slider
        label="Konum"
        className="slider-knobbed"
        value={dur ? Math.min(1, t / dur) : 0}
        buffered={dur ? buffered / dur : 0}
        disabled={idle || !dur}
        format={(v) => fmtClock(v * dur)}
        step={dur ? 10 / dur : 0.05}
        onCommit={(v) => seekTo(v * dur)}
      />
      <span className="pb-time tnum">{fmtClock(dur)}</span>
    </div>
  );
}

function Uptime({ since }: { since: string }) {
  return <span className="pb-time tnum">{uptime(since, useNow(10_000))}</span>;
}

/** Says how far behind the broadcast the picture is, and returns to live when it fell back. */
function LiveButton() {
  const behind = usePlayer((s) => s.behindLive || !s.intent);
  useNow(1000);
  const latency = liveLatency();
  const delay = latency === null ? null : `${latency.toFixed(1).replace(".", ",")} sn`;
  return (
    <button
      type="button"
      className="live-btn tnum"
      data-behind={behind ? "" : undefined}
      data-tip={behind ? "Yayının şu anına git" : delay ? `Gecikme ${delay}` : "Canlı"}
      onClick={goLive}
    >
      <LiveDot />
      {behind ? "Canlıya dön" : "CANLI"}
    </button>
  );
}

export function Volume() {
  const volume = useStore(prefs, (s) => s.volume);
  const muted = useStore(prefs, (s) => s.muted);
  const off = muted || volume === 0;
  return (
    <div className="pb-volume">
      <IconButton
        variant="glyph"
        icon={off ? "volumeOff" : volume < 0.5 ? "volumeLow" : "volume"}
        tip={off ? "Sesi aç" : "Sessiz"}
        tipKey="M"
        onClick={toggleMute}
      />
      <Slider
        label="Ses"
        className="slider-volume"
        value={off ? 0 : volume}
        format={(v) => `%${Math.round(v * 100)}`}
        onInput={setVolume}
      />
    </div>
  );
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const times = (v: number) => `${String(v).replace(".", ",")}×`;

export function Quality() {
  const kind = usePlayer((s) => s.source?.kind);
  const levels = usePlayer((s) => s.levels);
  const level = usePlayer((s) => s.level);
  const activeLevel = usePlayer((s) => s.activeLevel);
  const speed = usePlayer((s) => s.speed);
  const stats = useStore(prefs, (s) => s.statsOpen);
  const active = levels.find((l) => l.index === activeLevel);
  const chosen = levels.find((l) => l.index === level);
  const vod = !!kind && kind !== "live";
  const items: MenuItem[] = [];
  if (levels.length) {
    items.push(
      { header: "Kalite" },
      { label: active && level === -1 ? `Otomatik (${active.label})` : "Otomatik", checked: level === -1, onSelect: () => setLevel(-1) },
      ...levels.map((l) => ({ label: l.label, checked: level === l.index, onSelect: () => setLevel(l.index) })),
    );
  }
  if (vod) {
    items.push(
      { header: "Hız" },
      ...SPEEDS.map((v) => ({ label: v === 1 ? "Normal" : times(v), checked: speed === v, onSelect: () => setSpeed(v) })),
    );
  }
  if (items.length) {
    items.push({ sep: true }, { label: "Yayın istatistikleri", checked: stats, onSelect: () => prefs.set({ statsOpen: !stats }) });
  }
  return (
    <button
      type="button"
      className="pb-quality tnum"
      disabled={!items.length}
      data-tip={vod ? "Kalite ve hız" : "Kalite"}
      onClick={(e) => openMenu(e.currentTarget, items, { side: "top", align: "end" })}
    >
      {(level === -1 ? active?.label : chosen?.label) ?? (vod ? "Hız" : "Kalite")}
      {speed !== 1 && ` · ${times(speed)}`}
    </button>
  );
}

export function SettingsButton() {
  return (
    <IconButton
      variant="glyph"
      icon="settings"
      tip="Görünüm ve sohbet ayarları"
      data-popover-anchor=""
      onClick={(e) => openSettings(e.currentTarget, "view")}
    />
  );
}

/** Screenshot, recording and downloads for what is playing. */
export function CaptureButtons() {
  const source = usePlayer((s) => s.source);
  const recording = recordingOf(useGrabs(), source?.channel.slug);

  const downloadMenu = (el: HTMLElement) => {
    if (!source || source.kind === "live") return;
    if (source.kind === "clip") {
      download(source);
      return;
    }
    const t = video.currentTime;
    const end = source.vod.durationMs / 1000;
    const part = (from: number, to: number): [number, number] => [Math.max(0, from), Math.min(end, to)];
    openMenu(
      el,
      [
        { header: "Orijinal kalitede indir" },
        { label: "Yayının tamamı", hint: fmtClock(end), onSelect: () => download(source) },
        { label: "Son 1 dakika", disabled: t < 5, onSelect: () => download(source, part(t - 60, t)) },
        { label: "Son 5 dakika", disabled: t < 5, onSelect: () => download(source, part(t - 300, t)) },
        { label: "Buradan sonraki 10 dakika", onSelect: () => download(source, part(t, t + 600)) },
        { label: "Buradan sona kadar", hint: fmtClock(end - t), onSelect: () => download(source, part(t, end)) },
      ],
      { side: "top", align: "end" },
    );
  };

  return (
    <>
      <IconButton
        variant="glyph"
        icon="camera"
        tip="Ekran görüntüsü"
        tipKey="S"
        disabled={!source}
        onClick={(e) =>
          openMenu(
            e.currentTarget,
            [
              { label: "Dosyaya kaydet", icon: "download", hint: "S", onSelect: () => void saveScreenshot() },
              { label: "Kopyala", icon: "copy", onSelect: () => void copyScreenshot() },
            ],
            { side: "top", align: "end" },
          )
        }
      />
      {source?.kind === "live" ? (
        <button
          type="button"
          className="rec-btn tnum"
          data-on={recording ? "" : undefined}
          data-tip={recording ? "Kaydı bitir" : "Yayını kaydet"}
          aria-label={recording ? "Kaydı bitir" : "Yayını kaydet"}
          onClick={() => toggleRecording(source)}
        >
          <Icon name={recording ? "stop" : "record"} size={14} />
          {recording && fmtClock(recording.seconds)}
        </button>
      ) : (
        <IconButton variant="glyph" icon="download" tip="İndir" disabled={!source} onClick={(e) => downloadMenu(e.currentTarget)} />
      )}
    </>
  );
}

/** Recordings and downloads of this session; only there once something was started. */
export function GrabsButton() {
  const list = useGrabs();
  const active = list.filter((g) => g.state === "running").length;
  if (!list.length) return null;
  return (
    <IconButton
      variant="glyph"
      icon="download"
      tip={active ? `${active} kayıt ya da indirme sürüyor` : "Kayıtlar ve indirmeler"}
      active={active > 0}
      data-popover-anchor=""
      onClick={(e) => openGrabs(e.currentTarget)}
    />
  );
}

export function ViewButtons() {
  const idle = usePlayer((s) => !s.source);
  const theater = usePlayer((s) => s.theater);
  const fullscreen = usePlayer((s) => s.fullscreen);
  const cinema = useCinema();
  const chatShown = useChatShown();
  const available = useStore(chat, (s) => s.target !== null);
  return (
    <>
      <IconButton
        variant="glyph"
        icon="chat"
        tip={chatShown ? "Sohbeti gizle" : "Sohbeti göster"}
        tipKey="C"
        active={chatShown}
        disabled={!available}
        onClick={toggleChat}
      />
      <IconButton
        variant="glyph"
        icon="theater"
        tip={cinema && !fullscreen ? "Sinema modundan çık" : "Sinema modu"}
        tipKey="T"
        active={theater && !fullscreen}
        disabled={idle}
        onClick={() => {
          if (fullscreen) void setFullscreen(false);
          setTheater(fullscreen || !theater);
        }}
      />
      <IconButton
        variant="glyph"
        icon={fullscreen ? "fullscreenExit" : "fullscreen"}
        tip={fullscreen ? "Tam ekrandan çık" : "Tam ekran"}
        tipKey="F"
        disabled={idle}
        onClick={() => void setFullscreen(!fullscreen)}
      />
    </>
  );
}
