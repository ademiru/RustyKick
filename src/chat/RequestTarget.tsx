import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { openExternal } from "../state/actions";
import { useRoom, type Room } from "../state/chat";
import type { CapturedLink } from "../state/chatLinks";
import { Icon } from "../ui/Icon";

const opened = t("Opened", "Açıldı");

/** Rewards stay in chat even after the streamer removes the queue entry. */
export function ActivityTarget({ entry }: { entry: CapturedLink }) {
  const room = useRoom();
  const current = useStore(room.links, (s) => s.entries.find((item) => item.id === entry.id));
  return <RequestTarget entry={current ?? entry} room={room} inline />;
}

export function RequestTarget({ entry, room, inline }: { entry: CapturedLink; room: Room; inline?: boolean }) {
  const target = entry.url === null ? null : new URL(entry.url);
  const youtube = target && /^(?:(?:www\.|m\.|music\.)?youtube\.com|(?:www\.)?youtu\.be)$/.test(target.host);
  const label = entry.url === null ? entry.request : entry.url;
  const action = target ? t(`Open in browser: ${label}`, `Tarayıcıda aç: ${label}`)
    : t(`Search YouTube for ${label}`, `YouTube’da ara: ${label}`);
  const name = youtube ? t("Open on YouTube", "YouTube’da aç") : target?.host ?? label;
  const detail = !target ? t("Search YouTube", "YouTube’da ara")
    : inline ? null : youtube ? target.searchParams.get("v") || target.pathname.slice(1) : label.slice(target.origin.length);
  const open = () => openExternal(entry.url ?? `https://www.youtube.com/results?search_query=${encodeURIComponent(label)}`, () => room.markOpened(entry));
  return (
    <button type="button" className="queue-link" data-song={entry.song && !youtube ? "" : undefined}
      data-youtube={youtube ? "" : undefined} data-tip={entry.url ?? action}
      aria-label={entry.opened ? `${opened} · ${action}` : action} onClick={open}>
      <Icon name={youtube ? "youtube" : entry.song ? "music" : "link"} size={youtube ? 20 : 16} />
      <b dir={target ? "ltr" : "auto"}>{name}</b>
      {entry.opened
        ? <strong className="queue-opened"><Icon name="check" size={13} />{opened}</strong>
        : <Icon name={target ? "external" : "search"} size={13} />}
      {detail && <span dir="ltr">{detail}</span>}
    </button>
  );
}
