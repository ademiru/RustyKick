import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { openLink, opensHere } from "../state/kickLinks";
import { useRoom, type Room } from "../state/chat";
import type { CapturedLink } from "../state/chatLinks";
import { Icon, type IconName } from "../ui/Icon";

const opened = t("Opened", "Açıldı");
const YOUTUBE = /^(?:(?:www\.|m\.|music\.)?youtube\.com|(?:www\.)?youtu\.be)$/;

/** How an entry reads before its real title is known, and what a click on it does. */
export function describe(entry: CapturedLink): { icon: IconName; youtube: boolean; name: string; site: string; action: string } {
  if (entry.url === null) {
    return { icon: "music", youtube: false, name: entry.request, site: t("Search on YouTube", "YouTube'da ara"), action: t(`Search YouTube for ${entry.request}`, `YouTube'da ara: ${entry.request}`) };
  }
  const url = new URL(entry.url);
  const youtube = YOUTUBE.test(url.host);
  const host = url.host.replace(/^www\./, "");
  const rest = `${url.pathname}${url.search}`.replace(/^\/$/, "");
  return {
    icon: youtube ? "youtube" : entry.song ? "music" : "link",
    youtube,
    name: youtube ? t("YouTube video", "YouTube videosu") : `${host}${rest}`,
    site: host,
    action: opensHere(entry.url) ? t(`Open in KickFlex: ${entry.url}`, `KickFlex'te aç: ${entry.url}`) : t(`Open in browser: ${entry.url}`, `Tarayıcıda aç: ${entry.url}`),
  };
}

export const openEntry = (entry: CapturedLink, done: () => void) =>
  openLink(entry.url ?? `https://www.youtube.com/results?search_query=${encodeURIComponent(entry.request)}`, done);

/** A request inside the chat itself. It stays there even after the streamer removes it from the queue. */
export function ActivityTarget({ entry: original }: { entry: CapturedLink }) {
  const room: Room = useRoom();
  const entry = useStore(room.links, (s) => s.entries.find((item) => item.id === original.id)) ?? original;
  const { icon, youtube, name, action } = describe(entry);
  return (
    <button type="button" className="queue-link" data-song={entry.song && !youtube ? "" : undefined} data-youtube={youtube ? "" : undefined}
      data-tip={entry.url ?? action} aria-label={entry.opened ? `${opened} · ${action}` : action} onClick={() => openEntry(entry, () => room.markOpened(entry))}>
      <Icon name={icon} size={youtube ? 20 : 16} />
      <b dir={entry.url ? "ltr" : "auto"}>{name}</b>
      {entry.opened
        ? <strong className="queue-opened"><Icon name="check" size={13} />{opened}</strong>
        : <Icon name={entry.url ? "external" : "search"} size={13} />}
    </button>
  );
}
