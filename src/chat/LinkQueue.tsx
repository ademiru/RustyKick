import { memo, useMemo, useState } from "react";
import { locale, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { openUser } from "../shell/panels";
import { copyText } from "../state/actions";
import type { Room } from "../state/chat";
import { requestKey, type CapturedLink } from "../state/chatLinks";
import { useLinkTitle } from "../state/linkTitles";
import { prefs, usePref } from "../state/prefs";
import { Button, EmptyState, IconButton } from "../ui/common";
import { Switch } from "../ui/form";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { describe, openEntry } from "./RequestTarget";
import "./linkQueue.css";

const clock = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
/** Names are fetched for the songs about to be played, not for a queue of two hundred. */
const NAMED = 12;

/** The same song asked for by several viewers is one row. */
type Ask = { first: CapturedLink; all: readonly CapturedLink[] };

function gather(entries: readonly CapturedLink[]): Ask[] {
  const asks = new Map<string, CapturedLink[]>();
  for (const e of entries) {
    const key = requestKey(e);
    const same = asks.get(key);
    if (same) same.push(e);
    else asks.set(key, [e]);
  }
  return [...asks.values()].map((all) => ({ first: all[0], all }));
}

const Row = memo(function Row({ ask, n, room, slug, next }: { ask: Ask; n: number | null; room: Room; slug: string; next?: boolean }) {
  const { first, all } = ask;
  const { icon, youtube, name, site, action } = describe(first);
  const known = useLinkTitle(first.url, n === null || n <= NAMED);
  const names = [...new Set(all.map((e) => e.username))];
  const text = first.url ?? first.request;
  return (
    <li className="q-row" data-opened={first.opened ? "" : undefined} data-next={next ? "" : undefined}>
      <button type="button" className="q-open" aria-label={known ? `${known.title} · ${action}` : action} data-tip={first.url ?? action}
        onClick={() => openEntry(first, () => all.forEach(room.markOpened))}>
        <span className="q-icon" data-youtube={youtube ? "" : undefined}><Icon name={first.opened ? "check" : icon} size={first.opened ? 16 : 19} /></span>
        <b dir="auto">{known?.title ?? name}</b>
        <span className="q-site">{known?.author ?? site}</span>
      </button>
      <div className="q-by">
        {n !== null && <span className="q-no tnum">{n}</span>}
        <button type="button" onClick={(e) => openUser(e.currentTarget, first.username, slug)}>{first.username}</button>
        {names.length > 1 && <span className="q-more" data-tip={names.slice(1).join(", ")}>{t(`+${names.length - 1} more`, `+${names.length - 1} kişi`)}</span>}
        <time className="tnum" dateTime={first.at}>{clock.format(Date.parse(first.at))}</time>
      </div>
      <div className="q-acts">
        {n !== null && n > 1 && first.song && <IconButton icon="toLive" variant="glyph" tip={t("Play next", "Sıradaki yap")} onClick={() => room.promote(first.id)} />}
        <IconButton icon="copy" variant="glyph" tip={first.url ? t("Copy link", "Bağlantıyı kopyala") : t("Copy request", "İsteği kopyala")}
          onClick={() => void copyText(text, first.url ? undefined : t("Request copied", "İstek kopyalandı"))} />
        <IconButton icon="x" variant="glyph" tip={t("Remove", "Kaldır")} onClick={() => all.forEach((e) => room.dismissLink(e.id))} />
      </div>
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

/** Plays the queue from the top, and decides who may still join it. */
function SongControls({ room, next }: { room: Room; next: Ask | undefined }) {
  const accepting = useStore(room.links, (s) => s.accepting);
  const limit = usePref("songLimit");
  const label = t("Accept requests", "İstek al");
  const limitText = (n: number) => n ? t(`${n} per viewer`, `Kişi başı ${n}`) : t("No limit", "Sınırsız");
  return (
    <div className="q-controls">
      <Button variant="primary" icon="play" disabled={!next} onClick={() => next && openEntry(next.first, () => next.all.forEach(room.markOpened))}>
        {t("Open next", "Sıradakini aç")}
      </Button>
      <button type="button" className="q-limit" aria-haspopup="menu" data-tip={t("Songs one viewer may have waiting", "Bir izleyicinin sırada bekleyebilecek şarkı sayısı")}
        onClick={(e) => openMenu(e.currentTarget, [0, 1, 2, 3, 5].map((n) => ({ label: limitText(n), checked: n === limit, onSelect: () => prefs.set({ songLimit: n }) })))}>
        {limitText(limit)}<Icon name="chevronDown" size={12} />
      </button>
      <span className="q-accept"><span>{t("Requests", "İstekler")}</span><Switch on={accepting} label={label} onChange={room.setAccepting} /></span>
    </div>
  );
}

function Songs({ room, slug }: { room: Room; slug: string }) {
  const entries = useStore(room.links, (s) => s.entries);
  const accepting = useStore(room.links, (s) => s.accepting);
  const [past, setPast] = useState(false);
  const { waiting, played } = useMemo(() => {
    const songs = entries.filter((e) => e.song);
    return { waiting: gather(songs.filter((e) => !e.opened)), played: gather(songs.filter((e) => e.opened)).reverse() };
  }, [entries]);
  return (
    <div className="q">
      <SongControls room={room} next={waiting[0]} />
      <div className="queue-feed" tabIndex={0}>
        {waiting.length ? <ol>{waiting.map((a, i) => <Row key={a.first.id} ask={a} n={i + 1} next={i === 0} room={room} slug={slug} />)}</ol>
          : accepting ? (
            <EmptyState icon="music" title={played.length ? t("The queue is empty", "Sıra boş") : t("No song requests yet", "Henüz şarkı isteği yok")}
              body={t("Viewers add songs with a music link, !sr artist – song, or a song reward.", "İzleyiciler müzik bağlantısı, !istek sanatçı – şarkı veya şarkı ödülüyle sıraya girer.")} />
          ) : (
            <EmptyState icon="music" title={t("Requests are closed", "İstekler kapalı")}
              body={t("Only songs paid for with channel points get in.", "Yalnızca kanal puanıyla istenen şarkılar sıraya girer.")}>
              <Button onClick={() => room.setAccepting(true)}>{t("Accept requests", "İstek al")}</Button>
            </EmptyState>
          )}
        {played.length > 0 && (
          <section className="q-past">
            <header>
              <button type="button" aria-expanded={past} onClick={() => setPast(!past)}><Icon name="chevronDown" size={14} />{t("Opened", "Açılanlar")} <span className="tnum">{played.length}</span></button>
              <button type="button" className="link" onClick={room.clearOpened}>{t("Clear", "Temizle")}</button>
            </header>
            {past && <ol>{played.map((a) => <Row key={a.first.id} ask={a} n={null} room={room} slug={slug} />)}</ol>}
          </section>
        )}
      </div>
    </div>
  );
}

function Links({ room, slug }: { room: Room; slug: string }) {
  const entries = useStore(room.links, (s) => s.entries);
  // The newest link is the one being talked about; a repeated one is listed once.
  const rows = useMemo(() => gather(entries.filter((e) => e.url !== null)).reverse(), [entries]);
  return (
    <div className="queue-feed" tabIndex={0}>
      {rows.length ? <ol>{rows.map((a) => <Row key={a.first.id} ask={a} n={null} room={room} slug={slug} />)}</ol> : (
        <EmptyState icon="link" title={t("No links yet", "Henüz bağlantı yok")}
          body={t("Links shared in chat will appear here with the sender and time.",
            "Sohbette paylaşılan bağlantılar, gönderen kişi ve saatle birlikte burada görünür.")} />
      )}
    </div>
  );
}

export const RequestList = ({ room, slug, song }: { room: Room; slug: string; song: boolean }) =>
  song ? <Songs room={room} slug={slug} /> : <Links room={room} slug={slug} />;
