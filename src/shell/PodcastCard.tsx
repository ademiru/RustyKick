import { useLayoutEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { t } from "../lib/i18n";
import { setPodcast, setTheater, sourceTitle, stop, togglePlay, usePlayer } from "../state/player";
import { enterDesk, leaveDesk } from "../state/podcastDesk";
import { prefs, usePref } from "../state/prefs";
import { openStreamer } from "../state/view";
import { Avatar, IconButton, LiveDot, Verified } from "../ui/common";
import { BackToLive, Duration, Elapsed, LiveDelay, MomentsButton, PlayButton, SettingsButton, SkipButton, Timeline, useBehindLive, Volume } from "./controls";
import { Wave } from "./Podcast";

const EDGE = 12;
const DRAG_PX = 4;
/** Things on the card that are used, not dragged. */
const ACTIVE = "button, .slider";

function Status() {
  const phase = usePlayer((s) => s.phase);
  const kind = usePlayer((s) => s.source?.kind);
  const error = usePlayer((s) => s.error);
  if (phase === "error") return <span className="pc-kind">{error ?? t("Playback failed", "Oynatılamıyor")}</span>;
  if (phase === "ended") return <span className="pc-kind">{kind === "live" ? t("Stream ended", "Yayın sona erdi") : t("Ended", "Bitti")}</span>;
  if (phase === "loading" || phase === "waiting") return <span className="pc-kind">{t("Connecting", "Bağlanıyor")}</span>;
  return kind === "live"
    ? <span className="pc-kind" data-live=""><LiveDot />{t("Live podcast", "Canlı podcast")}</span>
    : <span className="pc-kind">{kind === "clip" ? t("Clip", "Klip") : t("Recording", "Kayıt")}</span>;
}

/** The player without a picture: a card that is dragged anywhere, inside the app or over the desktop. */
export function PodcastCard({ desk = false }: { desk?: boolean }) {
  const source = usePlayer((s) => s.source);
  const playing = usePlayer((s) => s.phase === "playing");
  const behind = useBehindLive();
  const saved = usePref("podcastBox");
  const el = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<[number, number] | null>(null);
  const [room, setRoom] = useState(0);
  const drag = useRef<[number, number] | null>(null);

  /** Keeps all of the card inside the window, below the top bar. */
  const fit = ([r, b]: [number, number]): [number, number] => {
    const w = el.current?.offsetWidth ?? 400, h = el.current?.offsetHeight ?? 160;
    const top = document.querySelector(".body")?.getBoundingClientRect().top ?? 0;
    return [Math.min(Math.max(EDGE, r), innerWidth - w - EDGE), Math.min(Math.max(EDGE, b), innerHeight - top - h - EDGE)];
  };
  useLayoutEffect(() => {
    if (desk) return;
    const page = document.querySelector(".island");
    if (!page) return;
    const place = () => setRoom(innerWidth - page.getBoundingClientRect().right);
    const settle = () => {
      place();
      setSpot((s) => (s ? fit(s) : s));
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(page);
    window.addEventListener("resize", settle);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", settle);
    };
  }, [desk]);

  if (!source) return null;
  const { channel } = source;
  const live = source.kind === "live";
  const open = t(`Go to ${channel.name}'s channel`, `${channel.name} kanalına git`);
  const goTo = () => {
    void leaveDesk();
    openStreamer(channel.slug);
  };
  // Until it is dragged, it rests in the corner of the page and moves with it.
  const [right, bottom] = spot ?? (saved ? fit(saved) : [room + 20, 20]);

  const grab = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest(ACTIVE)) return;
    if (desk) {
      void getCurrentWindow().startDragging();
      return;
    }
    const card = e.currentTarget;
    const { clientX: x, clientY: y, pointerId } = e;
    drag.current = null;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (!drag.current && Math.hypot(ev.clientX - x, ev.clientY - y) < DRAG_PX) return;
      if (!drag.current) card.setPointerCapture(pointerId);
      drag.current = fit([right - (ev.clientX - x), bottom - (ev.clientY - y)]);
      setSpot(drag.current);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (drag.current) prefs.set({ podcastBox: drag.current });
      drag.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  return (
    <div ref={el} className="pc" data-desk={desk ? "" : undefined} role="region" aria-label={t("Podcast player", "Podcast oynatıcısı")}
      style={desk ? undefined : { right, bottom }} onPointerDown={grab} onDoubleClick={(e) => { if (!(e.target as Element).closest(ACTIVE)) togglePlay(); }}>
      <button type="button" className="pc-cover" aria-label={open} data-tip={desk ? undefined : open} onClick={goTo}>
        <Avatar src={channel.avatar} name={channel.name} size={84} />
      </button>
      <div className="pc-main">
        <div className="pc-top">
          <Status />
          {desk
            ? <IconButton variant="glyph" icon="external" tip={t("Back to KickFlex", "KickFlex'e dön")} tipKey="Esc" onClick={() => void leaveDesk()} />
            : <>
                <IconButton variant="glyph" icon="mini" tip={t("Float over the desktop", "Masaüstüne al")} onClick={() => void enterDesk()} />
                <IconButton variant="glyph" icon="theater" tip={t("Large view", "Büyüt")} tipKey="T" onClick={() => setTheater(true)} />
              </>}
          <IconButton variant="glyph" icon="film" tip={t("Show the picture", "Görüntüyü aç")} tipKey="A" onClick={() => setPodcast(false)} />
          <IconButton variant="glyph" icon="x" tip={t("Stop listening", "Dinlemeyi bitir")} onClick={stop} />
        </div>
        <strong className="pc-title" data-tip={desk ? undefined : sourceTitle(source)}>{sourceTitle(source) || channel.name}</strong>
        <button type="button" className="pc-name" onClick={goTo}>{channel.name}{channel.verified && <Verified size={13} />}</button>
      </div>
      <Wave active={playing} />
      {!live && <div className="pc-line"><Elapsed /><Timeline /><Duration /></div>}
      <div className="pc-row">
        <div><Volume /></div>
        <div><SkipButton back /><PlayButton /><SkipButton /></div>
        <div>
          {live && (behind ? <BackToLive /> : <LiveDelay />)}
          {!desk && <><MomentsButton /><SettingsButton /></>}
        </div>
      </div>
    </div>
  );
}
