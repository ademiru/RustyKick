import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { t } from "../lib/i18n";
import { useFrameSamples } from "./FramePreview";
import { player, playVod, registerSlot, setFullscreen, togglePlay, usePlayer, type SlotName } from "../state/player";
import { Button } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Feedback, StatsOverlay, useAwake, VideoControls, wheelVolume } from "./VideoControls";

const DBL_MS = 220;

function StateOverlay({ compact }: { compact?: boolean }) {
  const phase = usePlayer((s) => s.phase);
  const error = usePlayer((s) => s.error);
  const source = usePlayer((s) => s.source);
  const recording = usePlayer((s) => s.recording);
  const [slow, setSlow] = useState(false);

  // Only mention buffering when it lasts; short stalls stay silent.
  useEffect(() => {
    setSlow(false);
    if (phase !== "waiting" && phase !== "loading") return;
    const id = window.setTimeout(() => setSlow(true), 1200);
    return () => window.clearTimeout(id);
  }, [phase]);

  if (phase === "error")
    return (
      <div className="surface-state">
        <Icon name="alert" size={16} />
        <span>{error ?? t("Playback failed", "Oynatılamıyor")}</span>
        {!compact && (
          <Button icon="refresh" onClick={(e) => (e.stopPropagation(), togglePlay())}>
            {t("Try again", "Tekrar dene")}
          </Button>
        )}
      </div>
    );
  if (phase === "ended")
    return (
      <div className="surface-state">
        {source?.kind === "live" ? (
          <>
            <span>{t("Stream ended", "Yayın sona erdi")}</span>
            {recording && (
              <Button variant="primary" icon="play" onClick={(e) => {
                e.stopPropagation();
                void playVod(source.channel, recording);
              }}>
                {t("Watch recording", "Kaydı izle")}
              </Button>
            )}
          </>
        ) : (
          <Button icon="play" onClick={(e) => (e.stopPropagation(), togglePlay())}>
            {t("Replay", "Tekrar oynat")}
          </Button>
        )}
      </div>
    );
  if (phase === "paused")
    return (
      <div className="surface-paused" aria-hidden="true">
        <Icon name="play" size={compact ? 18 : 28} />
      </div>
    );
  if (slow)
    return <div className="surface-buffering" role="status"><i aria-hidden="true" />{phase === "loading" ? t("Loading", "Yükleniyor") : t("Buffering", "Arabelleğe alınıyor")}</div>;
  return null;
}

/**
 * A place the single <video> can live. The player store moves the element into the
 * highest-priority mounted surface (cinema > stage > mini) without restarting it.
 */
export function VideoSurface({
  slot,
  className,
  children,
  compact,
}: {
  slot: SlotName;
  className?: string;
  children?: ReactNode;
  compact?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const clickTimer = useRef(0);
  const awake = useAwake(root);
  const ownsVideo = usePlayer(s => s.slot === slot);
  useFrameSamples(ownsVideo && !compact);

  // Scrolled out of sight, the page's player gives the video up and it moves to the corner.
  const [inView, setInView] = useState(true);
  useEffect(() => {
    if (slot !== "stage") return;
    const io = new IntersectionObserver(
      ([e]) => setInView((was) => (e.rootBounds ? e.intersectionRatio > (was ? 0.2 : 0.45) : was)),
      { threshold: [0, 0.2, 0.45, 1] },
    );
    io.observe(root.current!);
    return () => io.disconnect();
  }, [slot]);
  useLayoutEffect(() => (inView ? registerSlot(slot, host.current!) : undefined), [slot, inView]);
  useEffect(() => () => window.clearTimeout(clickTimer.current), []);

  return (
    <div
      ref={root}
      className={`surface ${className ?? ""}`}
      data-awake={awake ? "" : undefined}
      onWheel={slot === "cinema" ? wheelVolume : undefined}
      onClick={() => {
        window.clearTimeout(clickTimer.current);
        clickTimer.current = window.setTimeout(togglePlay, DBL_MS);
      }}
      onDoubleClick={() => {
        window.clearTimeout(clickTimer.current);
        if (slot !== "mini") void setFullscreen(!player.get().fullscreen);
      }}
    >
      <div ref={host} className="surface-video" />
      <StateOverlay compact={compact} />
      {ownsVideo && <Feedback />}
      {!compact && <StatsOverlay />}
      {!compact && <VideoControls />}
      {children}
    </div>
  );
}
