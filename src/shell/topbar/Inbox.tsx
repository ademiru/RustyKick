import { useCallback, useState } from "react";
import { fmtAgo } from "../../lib/format";
import { t } from "../../lib/i18n";
import { useStore } from "../../lib/store";
import { clearNotes, inbox, readNotes, removeNote, unread, type Note } from "../../state/inbox";
import { notifications } from "../../state/notifications";
import { navigate } from "../../state/router";
import { Avatar, IconButton, Img, useNow } from "../../ui/common";
import { Switch } from "../../ui/form";
import { Icon } from "../../ui/Icon";
import { Popover } from "../../ui/Popover";

const title = t("Notifications", "Bildirimler");
const FILTERS: [Note["kind"] | null, string][] = [
  [null, t("All", "Tümü")],
  ["live", t("Live", "Yayınlar")],
  ["mention", t("Mentions", "Bahsedilmeler")],
  ["reward", t("Rewards", "Ödüller")],
];

function Row({ note, fresh, now, onOpen }: { note: Note; fresh: boolean; now: number; onOpen: () => void }) {
  return (
    <li data-kind={note.kind} data-fresh={fresh ? "" : undefined}>
      <button type="button" onClick={onOpen}>
        {note.kind === "reward" ? (note.image ? <Img src={note.image} className="inbox-prize" /> : <span className="cmd-glyph"><Icon name="gift" size={18} /></span>)
          : <Avatar src={note.image} name={note.title} size={36} />}
        <span className="inbox-text">
          <b>{note.title}</b>
          {note.text && <span dir="auto">{note.text}</span>}
        </span>
        <time className="tnum" dateTime={new Date(note.at).toISOString()}>{fmtAgo(note.at, now)}</time>
      </button>
      <IconButton variant="glyph" icon="x" tip={t("Remove", "Kaldır")} onClick={() => removeNote(note.id)} />
    </li>
  );
}

function Panel({ anchor, onClose, fresh }: { anchor: HTMLElement; onClose: () => void; fresh: ReadonlySet<string> }) {
  const notes = useStore(inbox, (s) => s.inboxNotes);
  const quiet = useStore(notifications, (s) => s.quietEnabled);
  const hours = useStore(notifications, (s) => `${s.quietStart}–${s.quietEnd}`);
  const [kind, setKind] = useState<Note["kind"] | null>(null);
  const now = useNow();
  const rows = kind ? notes.filter((n) => n.kind === kind) : notes;
  const quietLabel = t("Quiet hours", "Sessiz saatler");
  return (
    <Popover anchor={anchor} onClose={onClose} side="bottom" align="end" className="inbox" label={title}>
      <header>
        <h2>{title}</h2>
        {notes.length > 0 && <button type="button" className="link" onClick={clearNotes}>{t("Clear all", "Tümünü sil")}</button>}
      </header>
      {notes.length > 0 && (
        <div className="inbox-filters" role="group" aria-label={title}>
          {FILTERS.map(([id, name]) => <button key={name} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>{name}</button>)}
        </div>
      )}
      {rows.length ? (
        <ol>
          {rows.map((n) => (
            <Row key={n.id} note={n} now={now} fresh={fresh.has(n.id)} onOpen={() => {
              onClose();
              navigate(n.slug ? { name: "channel", slug: n.slug } : { name: "rewards" });
            }} />
          ))}
        </ol>
      ) : (
        <div className="inbox-empty">
          <Icon name="bell" size={22} />
          <b>{notes.length ? t("Nothing of this kind", "Bu türde bildirim yok") : t("You're all caught up", "Yeni bir şey yok")}</b>
          <p>{t("Turn on the bell on a channel to hear when it goes live. Mentions in the chats you open and chest prizes are kept here too.",
            "Bir kanalın zilini açarsan yayına girdiğinde haber gelir. Açtığın sohbetlerde senden bahsedilenler ve sandık ödüllerin de burada durur.")}</p>
        </div>
      )}
      <footer>
        <div><b>{quietLabel}</b><span className="tnum">{quiet ? hours : t("Off", "Kapalı")}</span></div>
        <Switch on={quiet} label={quietLabel} onChange={(quietEnabled) => notifications.set({ quietEnabled })} />
      </footer>
    </Popover>
  );
}

export function InboxButton() {
  const count = useStore(inbox, (s) => unread(s.inboxNotes));
  const [open, setOpen] = useState<{ anchor: HTMLElement; fresh: ReadonlySet<string> } | null>(null);
  const close = useCallback(() => {
    setOpen(null);
    readNotes();
  }, []);
  return (
    <>
      <IconButton
        variant="glyph"
        icon="bell"
        className="tb-btn"
        tip={count ? t(`${count} new`, `${count} yeni`) : title}
        tipSide="bottom"
        aria-label={count ? `${title} · ${t(`${count} new`, `${count} yeni`)}` : title}
        aria-haspopup="dialog"
        aria-expanded={!!open}
        onClick={(e) => {
          if (open) return close();
          // Marked read on opening, yet still told apart until it closes.
          const fresh = new Set(inbox.get().inboxNotes.filter((n) => !n.read).map((n) => n.id));
          readNotes();
          setOpen({ anchor: e.currentTarget, fresh });
        }}
      >
        {count > 0 && <span className="tb-count tnum">{count > 9 ? "9+" : count}</span>}
      </IconButton>
      {open && <Panel anchor={open.anchor} fresh={open.fresh} onClose={close} />}
    </>
  );
}
