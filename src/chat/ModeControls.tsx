import { useState } from "react";
import { api } from "../api/commands";
import { t } from "../lib/i18n";
import { handleSessionError } from "../state/auth";
import { applyModes, useChat } from "../state/chat";
import { Segmented, Switch } from "../ui/form";

type Mode = Parameters<typeof api.chatMode>[1];

const SLOW = [3, 5, 10, 30, 60];
const FOLLOW = [0, 10, 60, 1440, 10080];
const followLabel = (m: number) =>
  m === 0 ? t("Any", "Hepsi") : m % 1440 === 0 ? t(`${m / 1440} d`, `${m / 1440} gün`) : m % 60 === 0 ? t(`${m / 60} h`, `${m / 60} sa`) : t(`${m} min`, `${m} dk`);
/** Keeps a length set elsewhere (like 7 s) visible among the presets. */
const withCurrent = (presets: number[], now: number | null) =>
  now === null || presets.includes(now) ? presets : [...presets, now].sort((a, b) => a - b);

/** Moderators' switches. They follow what Kick reports, never a guess. */
export function ModeControls() {
  const channelId = useChat((s) => s.target?.channelId);
  const modes = useChat((s) => s.modes);
  const [busy, setBusy] = useState(false);
  if (!channelId || !modes) return null;

  const change = async (mode: Mode, on: boolean, value: number | null = null) => {
    if (busy) return;
    setBusy(true);
    try {
      applyModes(channelId, await api.chatMode(channelId, mode, on, value));
    } catch (e) {
      handleSessionError(e, t("Couldn't change the chat mode", "Sohbet modu değiştirilemedi"));
    } finally {
      setBusy(false);
    }
  };
  const row = (label: string, on: boolean, toggle: (on: boolean) => void) => (
    <div className="mode-row">
      <span>{label}</span>
      <Switch on={on} label={label} onChange={toggle} />
    </div>
  );

  return (
    <section className="mode-controls" aria-busy={busy}>
      <h3 className="tool-head">{t("Chat modes", "Sohbet modları")}</h3>
      {row(t("Slow mode", "Yavaş mod"), modes.slow !== null, (on) => void change("slow", on, on ? 5 : null))}
      {modes.slow !== null && (
        <Segmented label={t("Seconds between messages", "Mesajlar arası saniye")} value={modes.slow}
          options={withCurrent(SLOW, modes.slow).map((s) => [s, t(`${s} s`, `${s} sn`)] as const)}
          onChange={(s) => void change("slow", true, s)} />
      )}
      {row(t("Followers only", "Yalnızca takipçiler"), modes.followersOnly !== null, (on) => void change("followers", on, on ? 0 : null))}
      {modes.followersOnly !== null && (
        <Segmented label={t("Minimum follow time", "En az takip süresi")} value={modes.followersOnly}
          options={withCurrent(FOLLOW, modes.followersOnly).map((m) => [m, followLabel(m)] as const)}
          onChange={(m) => void change("followers", true, m)} />
      )}
      {row(t("Subscribers only", "Yalnızca aboneler"), modes.subscribersOnly, (on) => void change("subscribers", on))}
      {row(t("Emotes only", "Yalnızca emote"), modes.emotesOnly, (on) => void change("emotes", on))}
    </section>
  );
}
