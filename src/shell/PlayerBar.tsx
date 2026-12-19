import { api } from "../api/commands";
import type { Channel } from "../api/types";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { toggleFollow } from "../state/follow";
import { sourceThumb, sourceTitle, usePlayer } from "../state/player";
import { navigate } from "../state/router";
import { Img, IconButton, LiveDot } from "../ui/common";
import { GrabsButton, PlayButtons, Progress, Quality, SettingsButton, ViewButtons, Volume } from "./controls";

function NowPlaying() {
  const source = usePlayer((s) => s.source);
  const slug = source?.channel.slug ?? null;
  const { data: channel } = useQuery<Channel>(slug ? `channel:${slug}` : null, () => api.channelGet(slug!), 60_000);

  if (!source) return null;
  const following = channel?.following ?? false;
  return (
    <div className="pb-left">
      <button
        type="button"
        className="pb-open"
        data-tip={t("Go to channel", "Kanala git")}
        onClick={() => navigate({ name: "channel", slug: source.channel.slug })}
      >
        <span className="pb-cover">
          <Img src={sourceThumb(source) ?? source.channel.avatar} />
        </span>
        <span className="pb-text">
          <span className="pb-title-row">
            <span className="pb-title">{sourceTitle(source) || source.channel.name}</span>
            {source.kind === "live" ? (
              <span className="pb-tag pb-tag-live">
                <LiveDot />
                {t("LIVE", "CANLI")}
              </span>
            ) : (
              <span className="pb-tag">{source.kind === "vod" ? t("VOD", "KAYIT") : t("CLIP", "KLİP")}</span>
            )}
          </span>
          <span className="pb-sub">{source.channel.name}</span>
        </span>
      </button>
      <IconButton
        variant="glyph"
        icon={following ? "heartFill" : "heart"}
        className={following ? "is-on" : ""}
        tip={following ? t("Following", "Takip ediliyor") : t("Follow", "Takip et")}
        onClick={() => void toggleFollow(source.channel.slug, source.channel.name, following)}
      />
    </div>
  );
}

/** Remote for the picture in the corner. Edge-to-edge glass; the page scrolls underneath it. */
export function PlayerBar() {
  return (
    <footer className="playerbar">
      <NowPlaying />
      <div className="pb-center">
        <div className="pb-buttons">
          <PlayButtons />
        </div>
        <Progress />
      </div>
      <div className="pb-right">
        <Quality />
        <GrabsButton />
        <SettingsButton />
        <Volume />
        <ViewButtons />
      </div>
    </footer>
  );
}
