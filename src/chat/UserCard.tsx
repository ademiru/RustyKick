import { useState } from "react";
import { api } from "../api/commands";
import type { ChannelUser } from "../api/types";
import { fmtDate } from "../lib/format";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { closePanel } from "../shell/panels";
import { copyText, kickUrl, openExternal } from "../state/actions";
import { log, logVersion } from "../state/chatLog";
import { chatTools } from "../state/chatTools";
import { library, setNote } from "../state/library";
import { prefs } from "../state/prefs";
import { navigate } from "../state/router";
import { toast } from "../state/toasts";
import { Avatar, Button, IconButton, Skel } from "../ui/common";
import { Popover } from "../ui/Popover";

/** Adds or removes a username in one of the chat lists. */
export function toggleUser(list: "chatMutedUsers" | "chatFriends", username: string): boolean {
  const name = username.toLowerCase();
  const cur = prefs.get()[list];
  const on = !cur.includes(name);
  prefs.set({ [list]: on ? [...cur, name] : cur.filter((u) => u !== name) });
  return on;
}

export function UserCard({ username, slug, anchor }: { username: string; slug: string; anchor: DOMRect }) {
  const user = useQuery<ChannelUser>(`user:${slug}:${username}`, () => api.channelUser(slug, username), 5 * 60_000);
  useStore(logVersion, (s) => s.v);
  const key = username.toLowerCase();
  const person = log.people.get(key);
  const muted = useStore(prefs, (s) => s.chatMutedUsers.includes(key));
  const friend = useStore(prefs, (s) => s.chatFriends.includes(key));
  const [note, setText] = useState(library.get().notes[key] ?? "");
  const u = user.data;
  const rows: [string, string][] = u
    ? [
        ["Kick'e katılma", u.createdAt ? fmtDate(u.createdAt) : "bilinmiyor"],
        ["Bu kanalı takip", u.owner ? "Kanalın sahibi" : u.followingSince ? fmtDate(u.followingSince) : "Takip etmiyor"],
        ["Abonelik", u.subscribedMonths ? `${u.subscribedMonths} ay` : "Yok"],
        ["Bu oturumda", person ? `${person.count} mesaj · ${person.replies} yanıt` : "Henüz yazmadı"],
      ]
    : [];

  return (
    <Popover anchor={anchor} onClose={closePanel} className="usercard" label={username} side="left">
      <header className="usercard-head">
        <Avatar src={u?.avatar ?? null} name={username} size={44} />
        <div className="field-text">
          <button type="button" className="usercard-name" data-tip="Kullanıcı adını kopyala" onClick={() => void copyText(username, "Kullanıcı adı kopyalandı")}>
            {username}
          </button>
          <span className="field-hint">
            {u?.banned ? "Bu kanalda yasaklı" : u?.owner ? "Yayıncı" : u?.moderator ? "Moderatör" : "İzleyici"}
          </span>
        </div>
        <IconButton
          variant="glyph"
          icon="external"
          tip="kick.com'da aç"
          onClick={() => openExternal(kickUrl(u?.slug ?? key))}
        />
      </header>
      <dl className="usercard-facts tnum">
        {user.error && !u ? (
          <p className="field-hint">Bilgiler alınamadı</p>
        ) : u ? (
          rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))
        ) : (
          Array.from({ length: 4 }, (_, i) => <Skel key={i} h={12} w={`${70 + i * 7}%`} />)
        )}
      </dl>
      <textarea
        className="usercard-note"
        rows={2}
        placeholder="Yalnızca senin göreceğin bir not"
        value={note}
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value);
          setNote(username, e.target.value);
        }}
      />
      <div className="usercard-actions">
        <Button
          icon="list"
          onClick={() => {
            chatTools.set({ tab: "log", query: "", user: username });
            closePanel();
          }}
        >
          Mesajları
        </Button>
        <Button
          icon="tv"
          onClick={() => {
            closePanel();
            navigate({ name: "channel", slug: u?.slug ?? key.replace(/_/g, "-") });
          }}
        >
          Kanalı
        </Button>
        <Button icon="star" onClick={() => toast(toggleUser("chatFriends", username) ? `${username} öne çıkarılacak` : `${username} artık öne çıkmıyor`)}>
          {friend ? "Öne çıkarma" : "Öne çıkar"}
        </Button>
        <Button icon={muted ? "eye" : "eyeOff"} onClick={() => toast(toggleUser("chatMutedUsers", username) ? `${username} gizlendi` : `${username} yeniden görünüyor`)}>
          {muted ? "Göster" : "Gizle"}
        </Button>
      </div>
    </Popover>
  );
}
