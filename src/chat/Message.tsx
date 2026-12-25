import { memo, useEffect, useState, type ReactNode } from "react";
import type { ChatMessage, SubscriberBadge, Token } from "../api/types";
import { nameColor } from "../lib/color";
import { fmtClock } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { openUser } from "../shell/panels";
import { copyText } from "../state/actions";
import { linkMenu, openLink, openLinkAside, opensHere } from "../state/kickLinks";
import { isMention } from "../state/mentions";
import type { DeletedStyle } from "../state/prefs";
import { navigate } from "../state/router";
import { toast } from "../state/toasts";
import { useRoom, type ActivityRow, type ModRow, type Row } from "../state/chat";
import { chatLinkId, isSongReward } from "../state/chatLinks";
import { ACTIVITY_ICON, activityText, someone, withoutEmoteCodes } from "./activity";
import { ActivityTarget } from "./RequestTarget";
import { Icon, type IconName } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { BadgeRow, roleLabel } from "./Badges";
import { fateText } from "./fate";
import { frameOf } from "./frames";
import { isProtected, minutesText, punish } from "./modActions";
import { toggleUser } from "./UserCard";

const SPLIT = /(@[\p{L}\p{N}_]{2,25}|https?:\/\/[^\s]+|(?<![\p{L}\p{N}_./-])(?:www\.)?kick\.com\/[^\s]+)/giu;

function ChatAnchor({ url, id }: { url: string; id?: string }) {
  const room = useRoom();
  const href = /^https?:/i.test(url) ? url : `https://${url}`;
  const open = () => {
    const entry = id && room.links.get().entries.find((item) => item.id === id);
    if (entry && entry.url) openLink(entry.url, () => room.markOpened(entry));
    else openLink(href);
  };
  return (
    <a className="msg-link" href={href} data-tip={opensHere(href) ? t("Open in KickFlex", "KickFlex'te aç") : undefined}
      onClick={(e) => {
        e.preventDefault();
        if (e.ctrlKey) openLinkAside(href);
        else open();
      }}
      onAuxClick={(e) => {
        if (e.button !== 1) return;
        e.preventDefault();
        openLinkAside(href);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openMenu(e.currentTarget, linkMenu(href, open));
      }}>{url}</a>
  );
}

function Text({ text, messageId, token = 0 }: { text: string; messageId?: string; token?: number }) {
  if (!/@|http|kick\.com/i.test(text)) return <>{text}</>;
  const parts = text.split(SPLIT);
  let offset = 0;
  return (
    <>
      {parts.map((p, i) => {
        const start = offset;
        offset += p.length;
        if (i % 2 === 0) return p;
        if (p.startsWith("@")) return <span key={i} className="msg-at">{p}</span>;
        return <ChatAnchor key={i} url={p} id={messageId && chatLinkId(messageId, token, start)} />;
      })}
    </>
  );
}

export function Tokens({ message }: { message: ChatMessage }): ReactNode {
  const { tokens, id } = message;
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
      <Text key={i} text={t.text} messageId={id} token={i} />
    ),
  );
}

export const plainText = (tokens: Token[]) => tokens.map((t) => ("emote" in t ? t.emote.name : t.text)).join("");

const hm = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
const replyLabel = t("Reply", "Yanıtla");
const deleteLabel = t("Delete message", "Mesajı sil");

export type MessageActions = {
  me: string | null;
  slug: string;
  friends: string[];
  /** Part of the identity on purpose: rows re-render when it changes. */
  highlights: string[];
  times: boolean;
  badges: boolean;
  badgeLimit: number;
  subscriberBadges: SubscriberBadge[] | undefined;
  colors: boolean;
  deleted: DeletedStyle;
  onReply: ((m: ChatMessage) => void) | null;
  onMention: ((username: string) => void) | null;
  replayStart?: number;
  /** Only for moderators. */
  onDelete: ((m: ChatMessage) => void) | null;
  frames: string[];
  modButtons: "hover" | "always" | "off";
  modTimes: number[];
};

const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
};

function durationText(minutes: number) {
  if (minutes % 1440 === 0) return t(`${minutes / 1440} d`, `${minutes / 1440} gün`);
  if (minutes % 60 === 0) return t(`${minutes / 60} h`, `${minutes / 60} saat`);
  return t(`${minutes} min`, `${minutes} dk`);
}

/** Time left on a timeout, ticking each second only while it runs. */
export function Remaining({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now);
  const left = until - now;
  useEffect(() => {
    if (left <= 0) return;
    // Chat and composer can mount at different times. Tick at the expiry's second boundary.
    const next = until - (Math.ceil(left / 1000) - 1) * 1000;
    const id = window.setTimeout(() => setNow(Date.now()), Math.max(1, next - Date.now()));
    return () => window.clearTimeout(id);
  }, [left, until]);
  return left > 0 ? (
    <span className="mod-left tnum" data-tip={t("Time left", "Kalan süre")}>{mmss(left)}</span>
  ) : (
    <span className="mod-left" data-over="">{t("over", "bitti")}</span>
  );
}

const hms = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Who was banned or timed out, for how long, by whom, when, until when, and what they last said. */
export function ModLine({ row, slug, detailed = false }: { row: ModRow; slug: string; detailed?: boolean }) {
  const name = (username: string, cls: string) => (
    <button type="button" className={cls} onClick={(e) => openUser(e.currentTarget, username, slug)}>{username}</button>
  );
  const what =
    row.action === "ban" ? t("was banned", "kalıcı olarak yasaklandı")
    : row.action === "unban" ? t("had a restriction lifted", "için kısıtlama kaldırıldı")
    : row.minutes ? t(`was timed out for ${durationText(row.minutes)}`, `${durationText(row.minutes)} susturuldu`)
    : t("was timed out", "susturuldu");
  return (
    <div className="msg mod-row" data-action={row.action} data-ended={row.ended ? "" : undefined}>
      <div className="mod-main">
        <Icon name={row.action === "unban" ? "check" : row.action === "ban" ? "ban" : "clock"} size={17} />
        <span className="mod-text">{name(row.user, "mod-user")} {what}</span>
        {row.ended ? <span className="mod-left" data-over="">
          {row.ended === "lifted" ? t("Lifted", "Kaldırıldı") : t("Replaced", "Değişti")}
        </span> : row.action === "timeout" && row.until != null && <Remaining until={row.until} />}
      </div>
      <div className="mod-meta">
        {row.moderator
          ? <>{t("by ", "Mod: ")}{name(row.moderator, "mod-by")}</>
          : <span>{t("Moderator not disclosed", "Moderatör belirtilmedi")}</span>}
        <span className="tnum"> · {hms.format(row.at)}</span>
        {!row.ended && row.action === "timeout" && row.until != null && (
          <span className="tnum"> · {t("End", "Bitiş")} {new Date(row.until).toDateString() !== new Date(row.at).toDateString()
            ? new Date(row.until).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
            : hms.format(row.until)}</span>
        )}
      </div>
      {row.reason && <p className="mod-said"><span>{t("Reason", "Gerekçe")}</span> {row.reason}</p>}
      {detailed && row.lastMessage && (
        <details className="mod-context">
          <summary>{t("Last message before action", "İşlemden önceki son mesaj")}</summary>
          <p>{row.lastMessage}</p>
        </details>
      )}
    </div>
  );
}

function ActivityLine({ row, slug }: { row: ActivityRow; slug: string }) {
  const { a, parts } = row;
  const sender = a.user
    ? <button type="button" className="activity-user" onClick={(e) => openUser(e.currentTarget, a.user!, slug)}>{a.user}</button>
    : <span className="activity-user">{someone}</span>;
  const content = parts?.map((part, i) => typeof part === "string"
    ? <p key={i} dir="auto">{part}</p>
    : <ActivityTarget key={part.id} entry={part} />);
  if (a.kind === "reward") {
    const song = isSongReward(a.title);
    return (
      <div className="msg msg-reward">
        <div className="reward-heading">
          <Icon name={song ? "music" : "gift"} size={16} />
          {sender}
          <span>{a.title}</span>
          <time className="tnum">{hm.format(row.at)}</time>
        </div>
        {content}
      </div>
    );
  }
  return (
    <div className="msg msg-activity" data-kind={a.kind}>
      <Icon name={ACTIVITY_ICON[a.kind]} size={16} />
      <div>
        {sender} {activityText(a)}
        {content ?? (a.text && <p><Text text={withoutEmoteCodes(a.text)} /></p>)}
      </div>
    </div>
  );
}

const shortTime = (m: number) => (m % 1440 === 0 ? t(`${m / 1440}d`, `${m / 1440}gn`) : m % 60 === 0 ? t(`${m / 60}h`, `${m / 60}sa`) : t(`${m}m`, `${m}dk`));

function Act({ icon, tip, run, cls = "" }: { icon: IconName; tip: string; run: () => void; cls?: string }) {
  return (
    <button type="button" className={`msg-act ${cls}`} data-tip={tip} aria-label={tip} onClick={run}>
      <Icon name={icon} size={14} />
    </button>
  );
}

export const MessageRow = memo(function MessageRow({ row, actions }: { row: Row; actions: MessageActions }) {
  if (row.kind === "mod") return <ModLine row={row} slug={actions.slug} />;
  if (row.kind === "activity") return <ActivityLine row={row} slug={actions.slug} />;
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
  // Your own words stay readable to you, with what became of them.
  const own = m.user.username.toLowerCase() === actions.me?.toLowerCase();
  if (row.deleted && actions.deleted === "hide" && !own) return null;
  const mention = isMention(m, actions.me);
  const friend = actions.friends.includes(m.user.username.toLowerCase());

  const frame = frameOf(m, actions.frames);
  const quick = !!actions.onDelete && actions.modButtons !== "off";

  const menu = (e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    const name = m.user.username;
    const anchor = e.currentTarget.querySelector<HTMLElement>(".msg-name") ?? e.currentTarget;
    openMenu(anchor, [
      { header: name },
      ...(actions.onReply && !row.deleted ? [{ label: replyLabel, icon: "reply" as const, onSelect: () => actions.onReply!(m) }] : []),
      ...(actions.me && actions.onMention ? [{ label: t("Mention", "Bahset"), icon: "chat" as const, onSelect: () => actions.onMention!(name) }] : []),
      { label: t("Copy message", "Mesajı kopyala"), icon: "copy", onSelect: () => void copyText(plainText(m.tokens), t("Message copied", "Mesaj kopyalandı")) },
      { label: t("Copy username", "Kullanıcı adını kopyala"), icon: "copy", onSelect: () => void copyText(name, t("Username copied", "Kullanıcı adı kopyalandı")) },
      { sep: true },
      ...(actions.onDelete ? [
        ...(row.deleted ? [] : [{ label: deleteLabel, icon: "trash" as const, onSelect: () => actions.onDelete!(m) }]),
        ...(isProtected(m, actions.me) ? [] : [
          ...actions.modTimes.map((min) => ({ label: t(`Time out for ${minutesText(min)}`, `${minutesText(min)} sustur`), icon: "clock" as const, onSelect: () => void punish(actions.slug, name, "timeout", min) })),
          { label: t("Ban", "Yasakla"), icon: "x" as const, onSelect: () => void punish(actions.slug, name, "ban") },
          { label: t("With a reason…", "Gerekçe yazarak…"), icon: "more" as const, onSelect: () => openUser(anchor, name, actions.slug) },
        ]),
        { sep: true as const },
      ] : []),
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

  // Always shown, they float at the end of the first line, so they have to come before the text.
  const always = quick && actions.modButtons === "always";
  const acts = !row.deleted && (actions.onReply || quick) && (
    <div className="msg-acts" data-always={always ? "" : undefined}>
      {quick && (
        <>
          <Act icon="trash" tip={deleteLabel} cls="msg-delete" run={() => actions.onDelete!(m)} />
          {!isProtected(m, actions.me) && (
            <>
              {actions.modTimes.map((min) => (
                <button key={min} type="button" className="msg-act msg-time-out tnum" data-tip={t(`Time out for ${minutesText(min)}`, `${minutesText(min)} sustur`)}
                  aria-label={t(`Time out for ${minutesText(min)}`, `${minutesText(min)} sustur`)}
                  onClick={() => void punish(actions.slug, m.user.username, "timeout", min)}>
                  {shortTime(min)}
                </button>
              ))}
              <Act icon="ban" tip={t("Ban", "Yasakla")} cls="msg-ban" run={() => void punish(actions.slug, m.user.username, "ban")} />
            </>
          )}
        </>
      )}
      {actions.onReply && <Act icon="reply" tip={replyLabel} run={() => actions.onReply!(m)} />}
    </div>
  );

  return (
    <div className="msg" data-mention={mention ? "" : undefined} data-friend={friend ? "" : undefined} data-frame={frame} data-odd={row.odd ? "" : undefined} data-deleted={row.deleted ? "" : undefined} data-own={own ? "" : undefined} onContextMenu={menu}>
      {m.replyTo && (
        <div className="msg-reply">
          <Icon name="reply" size={12} />
          <span className="msg-reply-user">@{m.replyTo.user}</span>
          <span className="msg-reply-text">{m.replyTo.text.replace(/\[emote:\d+:([^\]]*)\]/g, "$1")}</span>
        </div>
      )}
      {(frame === "moderator" || frame === "broadcaster") && (
        <div className="msg-role"><Icon name={frame === "moderator" ? "shield" : "tv"} size={12} />{roleLabel(frame)}</div>
      )}
      {always && acts}
      <div className="msg-body">
        <span className="msg-author">
          {actions.times && <span className="msg-time tnum">{actions.replayStart !== undefined
            ? fmtClock((Date.parse(m.at) - actions.replayStart) / 1000)
            : hm.format(new Date(m.at))}</span>}
          {actions.badges && m.badges.length > 0 && (
            <BadgeRow badges={m.badges} subscriberBadges={actions.subscriberBadges} limit={actions.badgeLimit} />
          )}
          {actions.replayStart !== undefined ? (
            <span className="msg-name" style={actions.colors ? { color: nameColor(m.user.color, m.user.username) } : undefined}>{m.user.username}</span>
          ) : (
            <button
              type="button"
              className="msg-name"
              style={actions.colors ? { color: nameColor(m.user.color, m.user.username) } : undefined}
              onClick={(e) => openUser(e.currentTarget, m.user.username, actions.slug)}
            >
              {m.user.username}
            </button>
          )}
        </span>
        <span className="msg-text">{row.deleted && actions.deleted === "label" && !own ? <em className="msg-gone">{t("message deleted", "mesaj silindi")}</em> : <Tokens message={m} />}</span>
      </div>
      {own && row.fate && (
        <div className="msg-fate"><Icon name={row.fate.by === "unconfirmed" ? "clock" : "ban"} size={13} /><span>{fateText(row.fate)}</span></div>
      )}
      {!always && acts}
    </div>
  );
});
