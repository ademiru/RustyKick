import { memo, useState } from "react";
import { locale, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { openUser } from "../shell/panels";
import { copyText } from "../state/actions";
import { RequestTarget } from "./RequestTarget";
import type { Room } from "../state/chat";
import type { CapturedLink } from "../state/chatLinks";
import { Button, EmptyState, IconButton } from "../ui/common";
import "./linkQueue.css";

const clock = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const LinkRow = memo(function LinkRow({ link, room, slug }: { link: CapturedLink; room: Room; slug: string }) {
  const { url, username, at } = link;
  const label = link.url === null ? link.request : link.url;
  return (
    <li className="queue-row">
      <div className="queue-sender">
        <button type="button" data-tip={username} onClick={(e) => openUser(e.currentTarget, username, slug)}>{username}</button>
        <time className="tnum" dateTime={at}>{clock.format(Date.parse(at))}</time>
        <IconButton icon="copy" variant="glyph" tip={url ? t("Copy link", "Bağlantıyı kopyala") : t("Copy request", "İsteği kopyala")}
          onClick={() => void copyText(label, url ? undefined : t("Request copied", "İstek kopyalandı"))} />
        <IconButton icon="x" variant="glyph" tip={t("Remove from queue", "Sıradan kaldır")} onClick={() => room.dismissLink(link.id)} />
      </div>
      <RequestTarget entry={link} room={room} />
    </li>
  );
});

export function ClearQueue({ room, song }: { room: Room; song: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const some = useStore(room.links, (s) => s.entries.some((e) => song ? e.song : e.url !== null));
  if (!some) return null;
  return (
    <Button variant="quiet" className="queue-clear" data-confirm={confirm ? "" : undefined}
      onBlur={() => setConfirm(false)}
      onKeyDown={(e) => {
        if (confirm && e.key === "Escape") {
          e.preventDefault();
          setConfirm(false);
        }
      }}
      onClick={() => {
        if (confirm) room.clearLinks(song);
        setConfirm(!confirm);
      }}>
      {confirm ? t("Clear this list?", "Liste temizlensin mi?") : t("Clear", "Temizle")}
    </Button>
  );
}

/** Requests or links in the order they came. */
export function RequestList({ room, slug, song }: { room: Room; slug: string; song: boolean }) {
  const entries = useStore(room.links, (s) => s.entries);
  const rows = entries.filter((e) => song ? e.song : e.url !== null);
  return (
    <div className="queue-feed" tabIndex={0}>
      {rows.length ? <ol>{rows.map((e) => <LinkRow key={e.id} link={e} room={room} slug={slug} />)}</ol> : song ? (
        <EmptyState icon="music" title={t("No song requests yet", "Henüz şarkı isteği yok")}
          body={t("Share a music link or type !sr artist – song in chat.",
            "Sohbete müzik bağlantısı gönderin veya !istek sanatçı – şarkı yazın.")} />
      ) : (
        <EmptyState icon="link" title={t("No links yet", "Henüz bağlantı yok")}
          body={t("Links shared in chat will appear here with the sender and time.",
            "Sohbette paylaşılan bağlantılar, gönderen kişi ve saatle birlikte burada görünür.")} />
      )}
    </div>
  );
}
