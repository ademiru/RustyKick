import { useState } from "react";
import { api } from "../api/commands";
import type { ChannelUser } from "../api/types";
import { nameColor } from "../lib/color";
import { fmtDate } from "../lib/format";
import { t } from "../lib/i18n";
import { fetchQuery, updateQueryData, useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { closePanel } from "../shell/panels";
import { copyText, kickUrl, openExternal } from "../state/actions";
import { useMe } from "../state/auth";
import { roomOf } from "../state/chat";
import { library, setNote } from "../state/library";
import { prefs } from "../state/prefs";
import { navigate } from "../state/router";
import { toast } from "../state/toasts";
import { Avatar, IconButton, Skel } from "../ui/common";
import { Icon, type IconName } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { Moderate } from "./Moderate";

/** Adds or removes a username in one of the chat lists. */
export function toggleUser(list: "chatMutedUsers" | "chatFriends", username: string): boolean {
  const name = username.toLowerCase();
  const cur = prefs.get()[list];
  const on = !cur.includes(name);
  prefs.set({ [list]: on ? [...cur, name] : cur.filter((u) => u !== name) });
  return on;
}

export function UserCard({ username, slug, anchor }: { username: string; slug: string; anchor: DOMRect }) {
  const me = useMe();
  const { log, logVersion, tools } = roomOf(slug);
  const key = username.toLowerCase();
  const userKey = `user:${slug}:${key}`;
  const loadUser = () => api.channelUser(slug, username);
  const user = useQuery(userKey, loadUser, me ? 0 : 5 * 60_000);
  useStore(logVersion, (s) => s.v);
  const person = log.people.get(key);
  const muted = useStore(prefs, (s) => s.chatMutedUsers.includes(key));
  const friend = useStore(prefs, (s) => s.chatFriends.includes(key));
  const [note, setText] = useState(library.get().notes[key] ?? "");
  const u = user.data;
  const rows: [string, string][] = u
    ? [
        [t("Joined Kick", "Kick'e katılma"), u.createdAt ? fmtDate(u.createdAt) : t("Unknown", "Bilinmiyor")],
        [t("Following since", "Takip başlangıcı"), u.owner ? t("Channel owner", "Kanalın sahibi") : u.followingSince ? fmtDate(u.followingSince) : t("Not following", "Takip etmiyor")],
        [t("Subscription", "Abonelik"), u.subscribedMonths
          ? t(`${u.subscribedMonths} ${u.subscribedMonths === 1 ? "month" : "months"}`, `${u.subscribedMonths} ay`)
          : t("None", "Yok")],
        [t("This session", "Bu oturumda"), person
          ? t(`${person.count} ${person.count === 1 ? "message" : "messages"}`, `${person.count} mesaj`)
          : t("No messages yet", "Henüz yazmadı")],
      ]
    : [];
  const role = u?.banned ? t("Banned or timed out", "Yasaklı veya susturulmuş")
    : u?.owner ? t("Broadcaster", "Yayıncı")
    : u?.moderator ? t("Moderator", "Moderatör")
    : t("Viewer", "İzleyici");
  const act = (icon: IconName, label: string, run: () => void, on?: boolean) => (
    <button type="button" aria-pressed={on} onClick={run}><Icon name={icon} size={18} />{label}</button>
  );

  return (
    <Popover anchor={anchor} onClose={closePanel} className="usercard" label={username} side="left">
      <header className="usercard-head">
        <Avatar src={u?.avatar ?? null} name={username} size={52} />
        <div className="field-text">
          <button type="button" className="usercard-name" style={person && { color: nameColor(person.color, person.username) }} data-tip={t("Copy username", "Kullanıcı adını kopyala")} onClick={() => void copyText(username, t("Username copied", "Kullanıcı adı kopyalandı"))}>
            {username}
          </button>
          <span className="usercard-role" data-role={u?.banned ? "banned" : u?.owner ? "owner" : u?.moderator ? "moderator" : undefined}>{role}</span>
        </div>
        <IconButton
          variant="glyph"
          icon="external"
          tip={t("Open on kick.com", "kick.com'da aç")}
          onClick={() => openExternal(kickUrl(u?.slug ?? key))}
        />
        <IconButton variant="glyph" icon="close" tip={t("Close", "Kapat")} tipKey="Esc" onClick={closePanel} />
      </header>
      <dl className="usercard-facts tnum">
        {user.error ? (
          <div className="field-hint">
            {t("Couldn't load user details", "Bilgiler alınamadı")}
            <button type="button" className="link" onClick={user.reload}>{t("Retry", "Tekrar dene")}</button>
          </div>
        ) : u ? (
          rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))
        ) : (
          Array.from({ length: 4 }, (_, i) => <div key={i}><Skel h={11} w="58%" /><Skel h={13} w="82%" /></div>)
        )}
      </dl>
      <textarea
        className="usercard-note"
        rows={1}
        placeholder={t("A note only you can see", "Yalnızca senin göreceğin bir not")}
        value={note}
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value);
          setNote(username, e.target.value);
        }}
      />
      <div className="usercard-actions">
        {act("list", t("Messages", "Mesajları"), () => {
          tools.set({ tab: "log", query: "", user: username });
          closePanel();
        })}
        {act("tv", t("Channel", "Kanalı"), () => {
          closePanel();
          navigate({ name: "channel", slug: u?.slug ?? key.replace(/_/g, "-") });
        })}
        {act("star", t("Highlight", "Öne çıkar"), () => toast(toggleUser("chatFriends", username)
          ? t(`Highlighting messages from ${username}`, `${username} öne çıkarılacak`)
          : t(`Stopped highlighting messages from ${username}`, `${username} artık öne çıkmıyor`)), friend)}
        {act("eyeOff", t("Hide", "Gizle"), () => toast(toggleUser("chatMutedUsers", username)
          ? t(`Hid ${username}`, `${username} gizlendi`)
          : t(`${username} is visible again`, `${username} yeniden görünüyor`)), muted)}
      </div>
      {me && u && !user.error && !u.owner && !u.moderator && u.slug !== slug &&
        me.id !== u.id && me.username.toLowerCase() !== key && u.username.toLowerCase() === key && (
          <Moderate
            key={`${slug}:${me.id}:${u.id}`}
            slug={slug}
            me={me}
            target={u}
            onApplied={(banned) => {
              updateQueryData<ChannelUser>(userKey, (prev) => ({ ...prev, banned }));
              void fetchQuery(userKey, loadUser).catch(() => {});
            }}
          />
        )}
    </Popover>
  );
}
