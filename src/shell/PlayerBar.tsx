import { api } from "../api/commands";
import type { Channel } from "../api/types";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useFollowing } from "../pages/shared";
import { toggleFollow } from "../state/follow";
import { sourceTitle, stop, type Source } from "../state/player";
import { navigate } from "../state/router";
import { IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { prefs, usePref } from "../state/prefs";
import { StatsOverlay, VideoControls } from "./VideoControls";

/** Mounted only while the floating surface owns the video. */
export function PlayerBar({ source }: { source: Source }) {
  const { slug, name } = source.channel;
  const { data: channel } = useQuery<Channel>(`channel:${slug}`, () => api.channelGet(slug), 60_000);
  const following = useFollowing(channel);
  const floating = usePref("miniDock") === "float";
  const title = sourceTitle(source);
  const back = t("Back to channel", "Kanala dön");
  return (
    <>
      <StatsOverlay mini />
      <div className="vc-top mini-head" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="mini-channel"
          data-tip={`${back} · ${title || name}`}
          aria-label={`${back} · ${name}`}
          onClick={() => navigate({ name: "channel", slug })}
        >
          <Icon name="external" size={14} />
          <strong>{name}</strong>
          {source.kind !== "live" && <small>{source.kind === "vod" ? t("VOD", "KAYIT") : t("CLIP", "KLİP")}</small>}
          {title && <span>{title}</span>}
        </button>
        <IconButton
          variant="glyph"
          icon={following ? "heartFill" : "heart"}
          tip={following ? t("Following", "Takip ediliyor") : t("Follow", "Takip et")}
          active={following}
          onClick={() => void toggleFollow(slug, name, following)}
        />
        {floating && <IconButton variant="glyph" icon="pin" tip={t("Pin above chat", "Sohbetin üstüne sabitle")} onClick={() => prefs.set({ miniDock: "chat", chatOpen: true })} />}
        <IconButton variant="glyph" icon="x" tip={t("Close player", "Oynatıcıyı kapat")} onClick={stop} />
      </div>
      <VideoControls mini />
    </>
  );
}
