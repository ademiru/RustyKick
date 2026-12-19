import { memo, type ReactNode } from "react";
import type { ChatMessage, Token } from "../api/types";
import { nameColor } from "../lib/color";
import { locale, t } from "../lib/i18n";
import { openUser } from "../shell/panels";
import { copyText, openExternal } from "../state/actions";
import { isMention } from "../state/mentions";
import type { DeletedStyle } from "../state/prefs";
import { navigate } from "../state/router";
import { toast } from "../state/toasts";
import type { Row } from "../state/chat";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { BadgeIcon, sortBadges } from "./Badges";
import { toggleUser } from "./UserCard";

const SPLIT = /(@[\p{L}\p{N}_]{2,25}|https?:\/\/[^\s]+)/gu;

function Text({ text }: { text: string }) {
  if (!text.includes("@") && !text.includes("http")) return <>{text}</>;
  const parts = text.split(SPLIT);
  return (
    <>
      {parts.map((p, i) => {
        if (i % 2 === 0) return p;
        if (p.startsWith("@")) return <span key={i} className="msg-at">{p}</span>;
        return (
          <a
            key={i}
            className="msg-link"
            href={p}
            onClick={(e) => {
              e.preventDefault();
              openExternal(p);
            }}
          >
            {p}
          </a>
        );
      })}
    </>
  );
}

export function Tokens({ tokens }: { tokens: Token[] }): ReactNode {
  return tokens.map((t, i) =>
    "emote" in t ? (
      <img
        key={i}
        className="emote"
        src={t.emote.src}
        alt={t.emote.name}
        data-tip={t.emote.name}
        draggable={false}
        decoding="async"
      />
    ) : (
      <Text key={i} text={t.text} />
    ),
  );
}

export const plainText = (tokens: Token[]) => tokens.map((t) => ("emote" in t ? t.emote.name : t.text)).join("");

const hm = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
const replyLabel = t("Reply", "Yanıtla");

export type MessageActions = {
  me: string | null;
  slug: string;
  friends: string[];
  /** Part of the identity on purpose: rows re-render when it changes. */
  highlights: string[];
  times: boolean;
  badges: boolean;
  colors: boolean;
  deleted: DeletedStyle;
  onReply: ((m: ChatMessage) => void) | null;
  onMention: (username: string) => void;
};

export const MessageRow = memo(function MessageRow({ row, actions }: { row: Row; actions: MessageActions }) {
  if (row.kind === "sys")
    return (
      <div className="msg msg-sys">
        <span>{row.text}</span>
        {row.link && (
          <button type="button" className="link" onClick={() => navigate({ name: "channel", slug: row.link!.slug })}>
            {row.link.label}
          </button>
        )}
      </div>
    );

  const m = row.m;
  if (row.deleted && actions.deleted === "hide") return null;
  const mention = isMention(m, actions.me);
  const friend = actions.friends.includes(m.user.username.toLowerCase());

  const menu = (e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    const name = m.user.username;
    const anchor = e.currentTarget.querySelector<HTMLElement>(".msg-name") ?? e.currentTarget;
    openMenu(anchor, [
      { header: name },
      ...(actions.onReply ? [{ label: replyLabel, icon: "reply" as const, onSelect: () => actions.onReply!(m) }] : []),
      ...(actions.me ? [{ label: t("Mention", "Bahset"), icon: "chat" as const, onSelect: () => actions.onMention(name) }] : []),
      { label: t("Copy message", "Mesajı kopyala"), icon: "copy", onSelect: () => void copyText(plainText(m.tokens), t("Message copied", "Mesaj kopyalandı")) },
      { label: t("Copy username", "Kullanıcı adını kopyala"), icon: "copy", onSelect: () => void copyText(name, t("Username copied", "Kullanıcı adı kopyalandı")) },
      { sep: true },
      {
        label: t("Hide user", "Kullanıcıyı gizle"),
        icon: "eyeOff",
        onSelect: () => {
          toggleUser("chatMutedUsers", name);
          toast(t(`Hid ${name}`, `${name} gizlendi`), { label: t("Undo", "Geri al"), run: () => toggleUser("chatMutedUsers", name) });
        },
      },
    ]);
  };

  return (
    <div className="msg" data-mention={mention ? "" : undefined} data-friend={friend ? "" : undefined} data-odd={row.odd ? "" : undefined} data-deleted={row.deleted ? "" : undefined} onContextMenu={menu}>
      {m.replyTo && (
        <div className="msg-reply">
          <Icon name="reply" size={12} />
          <span className="msg-reply-user">@{m.replyTo.user}</span>
          <span className="msg-reply-text">{m.replyTo.text.replace(/\[emote:\d+:([^\]]*)\]/g, "$1")}</span>
        </div>
      )}
      <div className="msg-body">
        {actions.times && <span className="msg-time tnum">{hm.format(new Date(m.at))}</span>}
        {actions.badges && m.badges.length > 0 && (
          <span className="msg-badges">
            {sortBadges(m.badges).map((b, i) => (
              <BadgeIcon key={i} badge={b} />
            ))}
          </span>
        )}
        <button
          type="button"
          className="msg-name"
          style={actions.colors ? { color: nameColor(m.user.color, m.user.username) } : undefined}
          onClick={(e) => openUser(e.currentTarget, m.user.username, actions.slug)}
        >
          {m.user.username}
        </button>
        <span className="msg-text">{row.deleted && actions.deleted === "label" ? <em className="msg-gone">{t("message deleted", "mesaj silindi")}</em> : <Tokens tokens={m.tokens} />}</span>
      </div>
      {actions.onReply && !row.deleted && (
        <button
          type="button"
          className="msg-act"
          data-tip={replyLabel}
          aria-label={replyLabel}
          onClick={() => actions.onReply!(m)}
        >
          <Icon name="reply" size={14} />
        </button>
      )}
    </div>
  );
});
