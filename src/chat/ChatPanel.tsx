import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, toApiError } from "../api/commands";
import type { Channel, ChatMessage, ChatModes, Emote, EmoteSet } from "../api/types";
import { fmtClock, fmtDate, fmtSpan } from "../lib/format";
import { t } from "../lib/i18n";
import { load, save } from "../lib/storage";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { auth, handleSessionError, signIn, useMe } from "../state/auth";
import { openSettings } from "../shell/panels";
import { RoomContext, setChatTargets, useChat, useReplaySource, useRoom, useRooms, type ChatState, type ChatTarget, type ReplaySource, type Room } from "../state/chat";
import { setSplit, useMulti } from "../multi/state";
import { COMMANDS, parseCommand, runCommand } from "./modActions";
import { chatLock, type ChatLock } from "./access";
import { refreshStanding, useChatStanding } from "./role";
import { commandChoices, insertChoice, suggestions, type Choice } from "./completion";
import { isFiltered, isMention } from "../state/mentions";
import { quietRows } from "./quiet";
import { prefs, usePref } from "../state/prefs";
import { enterStreamer, openStreamer, toggleChat, useCinema } from "../state/view";
import { player } from "../state/player";
import { useRoute } from "../state/router";
import { toast } from "../state/toasts";
import { toggleFollow } from "../state/follow";
import { Avatar, Button, ErrorState, IconButton, Skel, Verified } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { BadgeRow } from "./Badges";
import { ChatTools } from "./ChatTools";
import { EmotePicker } from "./EmotePicker";
import { IdentityButton, IdentityPanel } from "./IdentityPanel";
import { PanelEdge } from "../ui/PanelEdge";
import { GiftLeaders } from "./GiftLeaders";
import { PanelGrip } from "./PanelGrip";
import { MessageRow, plainText, Remaining, Tokens, type MessageActions } from "./Message";
import { useReplay } from "./useReplay";
import "./moderate.css";
import "./replay.css";

const MAX_LEN = 500;

/** `undefined` while the channel loads, null without one. */
function useTarget(slug: string | null): ChatTarget | null | undefined {
  const { data } = useQuery<Channel>(slug ? `channel:${slug}` : null, () => api.channelGet(slug!), 60_000);
  return useMemo(
    () =>
      !slug ? null : data?.slug !== slug ? undefined
        : { channelId: data.id, chatroomId: data.chatroomId, slug: data.slug, name: data.name, modes: data.chatModes },
    [slug, data],
  );
}

/** Chat follows the open channel page; elsewhere it follows the playing channel. The multi view can split off a second one. */
export function useChatTargetSync() {
  const route = useRoute();
  const source = useStore(player, (s) => s.source);
  const cinema = useCinema();
  const main = useMulti((s) => s.main);
  const split = useMulti((s) => s.split);
  const multi = !cinema && route.name === "multi";
  const slug = !cinema && route.name === "channel" ? route.slug : multi ? main : (source?.channel.slug ?? null);
  const replay = !multi && source?.kind === "vod" && source.channel.slug === slug ? source : null;
  const first = useTarget(replay ? null : slug);
  const second = useTarget(multi && split !== slug ? split : null);
  useLayoutEffect(() => {
    setChatTargets(first ?? null, first ? second ?? null : null, replay);
  }, [first, second, replay]);
}

/** The picture beside a chat leads to its channel. */
function ToStreamer({ slug, name, children }: { slug: string; name: string; children: ReactNode }) {
  const label = t(`Go to ${name}'s channel`, `${name} kanalına git`);
  return <button type="button" className="to-streamer" aria-label={label} data-tip={label} onClick={() => openStreamer(slug)}>{children}</button>;
}

function ModeIcons({ modes }: { modes: ChatModes | null }) {
  if (!modes) return null;
  const minimum = modes.followersOnly !== null && modes.followersOnly > 0 ? fmtSpan(modes.followersOnly * 60_000) : null;
  return (
    <span className="chat-modes">
      {modes.slow !== null && modes.slow > 0 && (
        <span className="chat-mode" data-tip={t(`Slow mode · ${modes.slow}s`, `Yavaş mod · ${modes.slow} sn`)}>
          <Icon name="slow" size={14} />
        </span>
      )}
      {modes.followersOnly !== null && (
        <span
          className="chat-mode"
          data-tip={minimum
            ? t(`Followers only · follow for at least ${minimum}`, `Takipçi modu · en az ${minimum} takip`)
            : t("Followers only", "Takipçi modu")}
        >
          <Icon name="followers" size={14} />
        </span>
      )}
      {modes.subscribersOnly && (
        <span className="chat-mode" data-tip={t("Subscribers only", "Abone modu")}>
          <Icon name="star" size={14} />
        </span>
      )}
      {modes.emotesOnly && (
        <span className="chat-mode" data-tip={t("Emotes only", "Yalnızca emote")}>
          <Icon name="smile" size={14} />
        </span>
      )}
    </span>
  );
}

function Pinned({ actions }: { actions: MessageActions }) {
  const pinned = useChat((s) => s.pinned);
  const open = !usePref("chatPinCollapsed");
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    setExpired(false);
    if (!pinned?.finishAt) return;
    const ms = Date.parse(pinned.finishAt) - Date.now();
    if (ms <= 0) {
      setExpired(true);
      return;
    }
    const id = window.setTimeout(() => setExpired(true), Math.min(ms, 2 ** 31 - 1));
    return () => window.clearTimeout(id);
  }, [pinned]);

  if (!pinned || expired) return null;
  const m = pinned.message;
  return (
    <div className="chat-pinned" data-open={open ? "" : undefined}>
      <button type="button" className="chat-pinned-head" onClick={() => prefs.set({ chatPinCollapsed: open })} aria-expanded={open}>
        <Icon name="pin" size={12} />
        <span>
          {t("Pinned", "Sabitlenmiş")} ·{" "}
          {actions.badges && m.badges.length > 0 && (
            <BadgeRow badges={m.badges} subscriberBadges={actions.subscriberBadges} />
          )}
          {m.user.username}
        </span>
        <Icon name="chevronDown" size={12} className={open ? "" : "rot-90"} />
      </button>
      {open && (
        <div className="chat-pinned-body">
          <Tokens message={m} />
        </div>
      )}
    </div>
  );
}

function List({ actions, personal }: { actions: MessageActions; personal: number | undefined }) {
  const { retryChat, setPaused } = useRoom();
  const rows = useChat((s) => s.rows);
  const pending = useChat((s) => s.pending.length);
  const paused = useChat((s) => s.paused);
  const history = useChat((s) => s.history);
  const historyError = useChat((s) => s.historyError);
  return <MessageList {...{ actions, personal, rows, pending, paused, history, historyError, retryChat, setPaused }} />;
}

type ListProps = Pick<ChatState, "rows" | "paused" | "history" | "historyError"> & {
  actions: MessageActions;
  personal?: number;
  pending?: number;
  retryChat: () => void;
  setPaused: (paused: boolean) => void;
};

function MessageList({ actions, personal, rows: all, pending = 0, paused, history, historyError, retryChat, setPaused }: ListProps) {
  const replay = actions.replayStart !== undefined;
  const users = usePref("chatMutedUsers");
  const words = usePref("chatMutedWords");
  const bots = usePref("chatHideBots");
  const commands = usePref("chatHideCommands");
  const notices = usePref("chatNotices");
  const quiet = usePref("chatQuiet");
  const activity = usePref("chatActivity");
  const filtered = useMemo(() => {
    const f = { users, words, bots, commands };
    if (!users.length && !words.length && !bots && !commands && notices && activity && !personal) return all;
    return all.filter((r) => {
      if (r.kind === "mod") return notices && !(r.at === personal && r.action !== "unban" && r.user.toLowerCase() === actions.me?.toLowerCase());
      if (r.kind === "activity") return activity && !(r.a.user && users.includes(r.a.user.toLowerCase()));
      return r.kind === "sys" ? notices || !!r.link : r.m.user.username.toLowerCase() === actions.me?.toLowerCase() || !isFiltered(r.m, f);
    });
  }, [all, users, words, bots, commands, notices, activity, personal, actions.me]);
  const rows = useMemo(() => {
    if (!quiet) return filtered;
    const me = actions.me?.toLowerCase();
    return quietRows(filtered, m => {
      const name = m.user.username.toLowerCase();
      return name === me || actions.friends.includes(name) || isMention(m, actions.me)
        || m.badges.some(b => b.type === "moderator" || b.type === "broadcaster");
    });
  }, [filtered, quiet, actions]);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const intent = useRef(0);

  const toBottom = useCallback(() => {
    const el = scroller.current;
    if (el && !paused) el.scrollTop = el.scrollHeight;
  }, [paused]);

  useLayoutEffect(toBottom, [rows, toBottom]);

  useEffect(() => {
    const el = content.current;
    if (!el) return;
    const ro = new ResizeObserver(toBottom);
    ro.observe(el);
    return () => ro.disconnect();
  }, [toBottom]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (gap < 24) setPaused(false);
    else if (gap > 48 && performance.now() - intent.current < 1000) setPaused(true);
  };
  const markIntent = () => {
    intent.current = performance.now();
  };

  return (
    <>
      {quiet && (
        <button type="button" className="quiet-summary" onClick={() => prefs.set({ chatQuiet: false })}>
          <Icon name="sliders" size={14} />
          {t(`Quiet chat · ${filtered.length - rows.length} hidden`, `Sade sohbet · ${filtered.length - rows.length} gizli`)}
          <strong>{t("Show all", "Tümünü göster")}</strong>
        </button>
      )}
    <div className="chat-list-wrap">
      <div
        ref={scroller}
        className="chat-list"
        onScroll={onScroll}
        onWheel={markIntent}
        onPointerDown={markIntent}
        onKeyDown={markIntent}
        tabIndex={-1}
      >
        <div ref={content} className="chat-content">
          {history === "loading" && rows.length === 0 && (
            <div className="chat-skel">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="chat-skel-row">
                  <Skel w={60 + ((i * 37) % 50)} h={10} />
                  <Skel w={`${40 + ((i * 53) % 50)}%`} h={10} />
                </div>
              ))}
            </div>
          )}
          {history === "error" && rows.length === 0 && historyError && (
            <ErrorState error={historyError} onRetry={retryChat} compact />
          )}
          {history === "ready" && rows.length === 0 && <div className="chat-empty">{replay
            ? t("No messages at this point", "Bu bölümde mesaj yok") : t("No messages yet", "Henüz mesaj yok")}</div>}
          {rows.map((r) => (
            <MessageRow key={r.id} row={r} actions={actions} />
          ))}
          {replay && historyError && rows.length > 0 && <ErrorState error={historyError} onRetry={retryChat} compact />}
        </div>
      </div>
      {paused && (
        <button
          type="button"
          className="chat-jump"
          onClick={() => {
            setPaused(false);
            requestAnimationFrame(() => {
              const el = scroller.current;
              if (el) el.scrollTop = el.scrollHeight;
            });
          }}
        >
          <Icon name="chevronDown" size={12} />
          {pending > 0
            ? `${t(pending === 1 ? "New message" : "New messages", "Yeni mesajlar")} · ${pending >= 200 ? "200+" : pending}`
            : replay ? t("Sync with video", "Videoyla eşitle") : t("Jump to bottom", "En alta in")}
        </button>
      )}
    </div>
    </>
  );
}

function encode(text: string, byName: Map<string, Emote>): string {
  if (!byName.size) return text;
  return text.replace(/\S+/g, (w) => {
    const e = byName.get(w);
    return e ? `[emote:${e.id}:${e.name}]` : w;
  });
}

/** Everyone who wrote, oldest first. The log starts when you join, so the history on screen comes before it. */
function speakers({ chat, log }: Room) {
  const shown = chat.get().rows.flatMap((r) => (r.kind === "msg" ? [{ m: r.m, deleted: !!r.deleted }] : []));
  return [...shown, ...log.entries];
}

type Mute = ChatState["muted"];

function useActiveMute(username?: string) {
  const muted = useChat((s) => s.muted);
  const [, refresh] = useState(0);
  const active = muted && muted.user.toLowerCase() === username?.toLowerCase()
    && (muted.permanent || (muted.until != null && muted.until > Date.now()));
  useEffect(() => {
    if (!active || !muted?.until) return;
    const id = window.setTimeout(() => refresh((n) => n + 1), muted.until - Date.now() + 20);
    return () => window.clearTimeout(id);
  }, [active, muted]);
  return active ? muted : null;
}

function Composer({
  muted,
  lock,
  name,
  channelId,
  slug,
  modes,
  reply,
  setReply,
  moderator,
  draftRef,
}: {
  muted: Mute;
  lock: ChatLock;
  name: string;
  channelId: number;
  slug: string;
  modes: ChatModes | null;
  reply: ChatMessage | null;
  setReply: (m: ChatMessage | null) => void;
  moderator: boolean;
  draftRef: React.RefObject<((s: string) => void) | null>;
}) {
  const me = useMe();
  const room = useRoom();
  const ready = useStore(auth, (s) => s.ready);
  const busy = useStore(auth, (s) => s.signingIn);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(0);
  /** Messages leave one after another, so quick typing keeps its order. */
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const slow = moderator ? null : modes?.slow;
  const [picker, setPicker] = useState<"all" | "favorites" | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const pickerBtn = useRef<HTMLButtonElement>(null);
  const [styling, setStyling] = useState(false);
  const stylingBtn = useRef<HTMLButtonElement>(null);
  const closeStyling = useCallback(() => setStyling(false), []);
  const channelName = useChat((s) => s.target?.name) ?? slug;
  const emotes = useQuery<EmoteSet[]>(`emotes:${slug}`, () => api.channelEmotes(slug), 10 * 60_000);
  const silenced = !!muted || !!lock;
  const [caret, setCaret] = useState(-1);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<{ text: string; reply: ChatMessage | null } | null>(null);
  const catalog = useMemo(() => {
    const byName = new Map<string, Emote>();
    for (const set of emotes.data ?? []) {
      for (const e of set.emotes) if (!byName.has(e.name)) byName.set(e.name, e);
    }
    return byName;
  }, [emotes.data]);
  const completion = useMemo(() => !silenced && !picker && caret >= 0
    ? (moderator && commandChoices(text, caret, COMMANDS)) || suggestions(text, caret, text.includes("@") ? speakers(room) : [], catalog.values()) : null, [text, caret, catalog, silenced, picker, moderator, room]);
  const selected = completion && index < completion.choices.length ? index : 0;
  const choose = (choice: Choice) => {
    if (!completion) return;
    const next = insertChoice(text, completion.start, caret, choice.value);
    if (next.text.length > MAX_LEN) {
      toast(t("Message too long", "Mesaj çok uzun"));
      return;
    }
    setCaret(-1);
    setText(next.text);
    requestAnimationFrame(() => input.current?.setSelectionRange(next.caret, next.caret));
  };

  useEffect(() => {
    draftRef.current = (s: string) => {
      setText((t) => (t && !t.endsWith(" ") ? `${t} ${s}` : t + s));
      input.current?.focus();
    };
    return () => {
      draftRef.current = null;
    };
  }, [draftRef]);

  useEffect(() => {
    if (reply) input.current?.focus();
  }, [reply]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  const closePicker = useCallback(() => setPicker(null), []);

  if (!ready) return <div className="composer composer-off" />;
  const send = async () => {
    if (!me) {
      if (!busy) void signIn();
      return;
    }
    const command = parseCommand(text);
    if (command && !moderator) {
      // Never let a command slip into the chat as a message.
      toast(t("Only moderators can use this command here.", "Bu komutu burada yalnızca moderatörler kullanabilir."));
      return;
    }
    if (command) {
      setCaret(-1);
      if (command.do !== "help") setText("");
      void runCommand(command, { channelId, slug });
      return;
    }
    const content = encode(text.trim(), catalog);
    if (silenced || !content || (slow && sending) || cooldown > 0) return;
    if (Array.from(content).length > MAX_LEN) {
      toast(t(`Your message exceeds ${MAX_LEN} characters including emote codes.`, `Emote kodlarıyla birlikte mesaj ${MAX_LEN} karakteri geçiyor.`));
      return;
    }
    setSending((n) => n + 1);
    setCaret(-1);
    setText("");
    setReply(null);
    const ref = room.sending(content, reply);
    const job = line.current.then(() => api.chatSend(channelId, content, ref, reply?.id));
    line.current = job.catch(() => {});
    try {
      await job;
      room.accepted(ref);
      if (!input.current) return;
      if (slow) setCooldown(slow);
    } catch (e) {
      room.refused(ref);
      if (!input.current) return;
      if (input.current.value) setFailed({ text, reply });
      else {
        setText(text);
        setReply(reply);
      }
      const err = toApiError(e);
      if (err.kind === "rateLimited") toast(t("You're sending messages too fast. Wait a moment.", "Çok hızlı yazıyorsun, biraz bekle."));
      else if (err.kind === "blocked" || err.kind === "invalid") {
        const detail = err.message.toLowerCase();
        const why = err.message.replace(/^HTTP \d+(: )?/, "");
        if (detail.includes("no_links")) toast(t("This chat doesn't allow links.", "Bu sohbette bağlantı paylaşılamıyor."));
        else if (detail.includes("special_char")) toast(t("Too many special characters for this chat.", "Bu sohbet için çok fazla özel karakter var."));
        else if (detail.includes("account_age")) toast(t("Your account is too new for this chat.", "Hesabın bu sohbet için henüz çok yeni."));
        else if (detail.includes("original_message")) toast(t("The message you replied to is gone.", "Yanıtladığın mesaj artık yok."));
        else if (detail.includes("follower")) toast(t("Only followers can chat in this channel.", "Bu kanalda yalnızca takipçiler yazabilir."));
        else if (detail.includes("subscriber")) toast(t("Only subscribers can chat in this channel.", "Bu kanalda yalnızca aboneler yazabilir."));
        else if (detail.includes("emote")) toast(t("Check this channel's emote restrictions.", "Kanalın emote kısıtlamalarını kontrol et."));
        else if (detail.includes("slow")) toast(t("Slow mode is on. Wait a moment.", "Yavaş mod açık. Biraz bekle."));
        else if (detail.includes("banned")) {
          refreshStanding(slug);
          toast(t("You can't send messages in this channel.", "Bu kanalda mesaj gönderme iznin yok."));
        } else toast(t("Kick rejected your message. It's still in your draft.", "Kick mesajı reddetti. Mesajın taslakta kaldı.") + (why ? ` (${why})` : ""));
      } else handleSessionError(err, t("Couldn't send message", "Mesaj gönderilemedi"));
    } finally {
      setSending((n) => n - 1);
    }
  };

  const placeholder = !me
    ? busy ? t("Sign-in window open", "Giriş penceresi açık") : t("Sign in to send a message", "Göndermek için giriş yap")
    : cooldown > 0
      ? t(`Slow mode · ${cooldown}s`, `Yavaş mod · ${cooldown} sn`)
      : modes?.subscribersOnly
        ? t("Subscribers only", "Abone modu açık")
        : modes?.emotesOnly
          ? t("Emotes only", "Yalnızca emote")
          : t("Send a message", "Mesaj gönder");

  return (
    <div className="composer">
      {styling && me && <IdentityPanel me={me} channelId={channelId} slug={slug} name={channelName} anchor={stylingBtn.current} onClose={closeStyling} />}
      {picker && !silenced && (
        <EmotePicker
          initialTab={picker}
          sets={emotes.data}
          error={emotes.error}
          onRetry={emotes.reload}
          anchor={pickerBtn.current}
          onClose={closePicker}
          onPick={(e) => {
            const el = input.current;
            if (!el) return;
            const before = text.slice(0, el.selectionStart ?? text.length);
            const after = text.slice(el.selectionEnd ?? text.length);
            const left = before + (/\S$/.test(before) ? " " : "") + e.name + (/^\s/.test(after) ? "" : " ");
            if (left.length + after.length > MAX_LEN) {
              toast(t("There's no room for this emote in your message.", "Mesajda bu emote için yer kalmadı."));
              return;
            }
            setText(left + after);
            setPicker(null);
            el.focus();
            requestAnimationFrame(() => el.setSelectionRange(left.length, left.length));
          }}
        />
      )}
      {muted && (
        <div className="composer-muted" role="status">
          <Icon name={muted.permanent ? "ban" : "clock"} size={15} />
          <div>
            <strong>{muted.permanent ? t("Banned from chat", "Sohbetten yasaklandın")
              : muted.minutes ? t(`Timed out for ${muted.minutes} min`, `${muted.minutes} dk susturuldun`)
              : t("Timed out", "Susturuldun")}</strong>
            {muted.earlier ? (
              <small>{t("Since", "Başlangıç")}: {fmtDate(new Date(muted.at).toISOString())}
                {muted.permanent && <> · {t("no end date", "süresiz")}</>}</small>
            ) : <small>{muted.moderator ? `@${muted.moderator}` : t("Moderator not disclosed", "Moderatör belirtilmedi")}
              {muted.until && <> · {t("Ends", "Bitiş")} {new Date(muted.until).toLocaleTimeString(t("en-US", "tr-TR"), { hour: "2-digit", minute: "2-digit" })}</>}
            </small>}
            {muted.reason && <small>{t("Reason", "Gerekçe")}: {muted.reason}</small>}
          </div>
          {muted.until != null && <Remaining key={muted.at} until={muted.until} />}
        </div>
      )}
      {!muted && lock && (
        <div className="composer-muted composer-locked" role="status">
          <Icon name={lock.kind === "subscribers" ? "star" : lock.kind === "followers" ? "followers" : "clock"} size={15} />
          <div>
            <strong>{lock.kind === "subscribers" ? t("Only subscribers can chat", "Yalnızca aboneler yazabilir")
              : lock.kind === "followers" ? t("Only followers can chat", "Yalnızca takipçiler yazabilir")
              : t("You followed too recently", "Takibin henüz çok yeni")}</strong>
            {lock.kind === "followers" && !!modes?.followersOnly && (
              <small>{t(`You can write ${fmtSpan(modes.followersOnly * 60_000)} after following`, `Takip ettikten ${fmtSpan(modes.followersOnly * 60_000)} sonra yazabilirsin`)}</small>
            )}
            {lock.kind === "followAge" && (
              <small>{t(`This chat asks for ${fmtSpan(lock.minutes * 60_000)} of following`, `Bu sohbet en az ${fmtSpan(lock.minutes * 60_000)} takip istiyor`)}</small>
            )}
          </div>
          {lock.kind === "followAge" && <Remaining until={lock.until} />}
          {lock.kind === "followers" && (
            <Button icon="heart" onClick={() => void toggleFollow(slug, name, false)}>{t("Follow", "Takip et")}</Button>
          )}
        </div>
      )}
      {failed && <div className="composer-reply">
        <button type="button" className="composer-reply-text" data-tip={failed.text} onClick={() => {
          setFailed(text ? { text, reply } : null);
          setText(failed.text);
          setReply(failed.reply);
          setCaret(-1);
          input.current?.focus();
        }}>{t("Restore unsent draft", "Gönderilemeyen taslağı getir")} · {failed.text}</button>
        <button type="button" aria-label={t("Discard draft", "Taslağı sil")} onClick={() => setFailed(null)}><Icon name="x" size={12} /></button>
      </div>}
      {reply && (
        <div className="composer-reply">
          <Icon name="reply" size={12} />
          <span className="composer-reply-text">
            <b>@{reply.user.username}</b> {plainText(reply.tokens)}
          </span>
          <button type="button" className="composer-reply-x" aria-label={t("Cancel reply", "Yanıtı iptal et")} onClick={() => setReply(null)}>
            <Icon name="x" size={12} />
          </button>
        </div>
      )}
      {completion && <div className="chat-completions" role="listbox" id="chat-choices" aria-label={t("Suggestions", "Öneriler")}>
        {completion.choices.map((choice, i) => (
          <button type="button" role="option" key={choice.value} id={`chat-choice-${i}`} tabIndex={-1}
            aria-selected={i === selected} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(choice)}>
            {choice.image && <img src={choice.image} alt="" />}
            {choice.value}
            {choice.hint && <small>{choice.hint}</small>}
            {i === selected && <kbd>Tab</kbd>}
          </button>
        ))}
      </div>}
      <div className="composer-box">
        {me && <IdentityButton me={me} channelId={channelId} open={styling} onToggle={() => setStyling(!styling)} buttonRef={stylingBtn} />}
        <input
          ref={input}
          className="composer-input"
          value={text}
          maxLength={MAX_LEN}
          placeholder={silenced ? t("You can't chat right now", "Şu an yazamazsın") : placeholder}
          disabled={silenced}
          spellCheck={false}
          role="combobox"
          aria-label={t("Chat message", "Sohbet mesajı")}
          aria-autocomplete="list"
          aria-expanded={!!completion}
          aria-controls={completion ? "chat-choices" : undefined}
          aria-activedescendant={completion ? `chat-choice-${selected}` : undefined}
          onBlur={() => setCaret(-1)}
          onSelect={(e) => {
            const el = e.currentTarget;
            setCaret(el.selectionStart === el.selectionEnd ? el.selectionStart ?? -1 : -1);
          }}
          onChange={(e) => {
            setText(e.target.value);
            setIndex(0);
            setCaret(e.target.selectionStart ?? -1);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (completion && !e.shiftKey && !e.ctrlKey && !e.altKey) {
              const n = completion.choices.length;
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((selected + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
                return;
              }
              if (e.key === "Tab" || e.key === "Enter" || e.key === "Escape") {
                e.preventDefault();
                if (e.key === "Escape") setCaret(-1);
                else choose(completion.choices[selected]);
                return;
              }
            }
            if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === "e" && !silenced) {
              e.preventDefault();
              setPicker("favorites");
              return;
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            } else if (e.key === "Escape") {
              e.preventDefault();
              if (reply) setReply(null);
              else input.current?.blur();
            }
          }}
        />
        {text.length > MAX_LEN - 80 && <span className="composer-count tnum">{MAX_LEN - text.length}</span>}
        <IconButton
          ref={pickerBtn}
          data-prize-home="emote"
          variant="glyph"
          icon="smile"
          tip={t("Choose an emote", "Emote seç")}
          active={!!picker && !silenced}
          disabled={silenced}
          onClick={(e) => setPicker(picker ? null : e.shiftKey ? "favorites" : "all")}
          onContextMenu={e => { e.preventDefault(); setPicker("favorites"); }}
          tipKey={t("Favorites: Ctrl E", "Favoriler: Ctrl E")}
        />
        <IconButton
          variant="glyph"
          icon={me ? "send" : "login"}
          tip={me ? t("Send", "Gönder") : t("Sign in to chat", "Sohbet için giriş yap")}
          tipKey="Enter"
          disabled={me ? silenced || !text.trim() || (!!slow && sending > 0) || cooldown > 0 : busy}
          onClick={() => { input.current?.focus(); void send(); }}
        />
      </div>
    </div>
  );
}

const STATUS_TEXT: Record<string, string> = {
  connecting: t("Connecting", "Bağlanıyor"),
  reconnecting: t("Reconnecting", "Yeniden bağlanıyor"),
  offline: t("Disconnected", "Bağlantı yok"),
};


/** Shows a second chat, or goes back to one. Only where several streams play. */
function SplitButton({ other }: { other: string | null }) {
  const list = useMulti((s) => s.list);
  const main = useMulti((s) => s.main);
  if (list.length < 2) return null;
  const choices = list.filter((c) => c.slug !== main);
  const choose = (el: HTMLElement) =>
    openMenu(
      el,
      [
        { header: t("Second chat", "İkinci sohbet") },
        ...choices.map((c) => ({ label: c.name, checked: c.slug === other, onSelect: () => setSplit(c.slug) })),
        ...(other ? [{ sep: true as const }, { label: t("One chat", "Tek sohbet"), icon: "chat" as const, onSelect: () => setSplit(null) }] : []),
      ],
      { align: "end" },
    );
  return (
    <IconButton variant="glyph" icon="split" tip={t("Split the chat", "Sohbeti böl")} active={!!other} aria-haspopup="menu" onClick={(e) => choose(e.currentTarget)} />
  );
}

const isShare = (v: unknown): v is number => typeof v === "number" && v >= 0.2 && v <= 0.8;

/** Drag to share the height between two chats; double-click makes them equal. */
function SplitEdge({ share, onShare }: { share: number; onShare: (v: number) => void }) {
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const box = el.parentElement!.getBoundingClientRect();
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => onShare(Math.min(0.75, Math.max(0.25, (ev.clientY - box.top) / box.height)));
    el.addEventListener("pointermove", move);
    el.addEventListener("lostpointercapture", () => el.removeEventListener("pointermove", move), { once: true });
  };
  return (
    <div
      className="chat-split"
      role="separator"
      aria-orientation="horizontal"
      aria-label={t("Share the height", "Yüksekliği paylaştır")}
      aria-valuenow={Math.round(share * 100)}
      tabIndex={0}
      onPointerDown={down}
      onDoubleClick={() => onShare(0.5)}
      onKeyDown={(e) => {
        const by = e.key === "ArrowUp" ? -0.05 : e.key === "ArrowDown" ? 0.05 : 0;
        if (!by) return;
        e.preventDefault();
        onShare(Math.min(0.75, Math.max(0.25, share + by)));
      }}
    />
  );
}

export function ChatPanel({ overlay, streamer }: { overlay: boolean; streamer: boolean }) {
  const p = useStore(prefs, (s) => s);
  const [first, second] = useRooms();
  const replay = useReplaySource();
  const other = useStore(second.chat, (s) => replay ? null : s.target?.slug ?? null);
  const [share, setShare] = useState(() => load("chatSplit", 0.5, isShare));
  const pane = (room: Room, place: Place) => (
    <RoomContext.Provider key={room.id} value={room}>
      <ChatPane overlay={overlay} place={place} other={other} streamer={streamer} />
    </RoomContext.Provider>
  );
  return (
    <aside
      className="chat"
      aria-label={t("Chat", "Sohbet")}
      data-density={p.chatDensity}
      data-cards={streamer && p.streamerCards ? "" : undefined}
      data-stripes={p.chatStripes ? "" : undefined}
      data-overlay={overlay ? "" : undefined}
      data-split={other ? "" : undefined}
      style={
        {
          "--chat-font": `${p.chatFont}px`,
          "--card-font": `${p.streamerFont}px`,
          ...(p.chatFontFamily ? { "--chat-family": `${JSON.stringify(p.chatFontFamily)}, var(--font)` } : {}),
          "--chat-emote": `${p.chatEmote}px`,
          ...(p.chatWidth ? { "--chat": `${p.chatWidth}px` } : {}),
          ...(overlay ? { "--overlay": String(p.overlayOpacity) } : {}),
          "--share": share,
        } as React.CSSProperties
      }
    >
      {!streamer && <PanelEdge panel="chat" side={p.chatSide} />}
      {replay ? <ReplayPane key={`${replay.channel.id}:${replay.vod.id}`} source={replay} overlay={overlay} /> : pane(first, other ? "top" : "only")}
      {other && (
        <SplitEdge
          share={share}
          onShare={(v) => {
            setShare(v);
            save("chatSplit", v);
          }}
        />
      )}
      {other && pane(second, "bottom")}
    </aside>
  );
}

function ReplayPane({ source, overlay }: { source: ReplaySource; overlay: boolean }) {
  const { channel } = source;
  const { start, available, position, ...list } = useReplay(source);
  const phase = useStore(player, (s) => s.phase);
  const me = useMe();
  const p = useStore(prefs, (s) => s);
  const actions = useMemo<MessageActions>(() => ({
    me: me?.username ?? null, slug: channel.slug, replayStart: start,
    friends: p.chatFriends, highlights: p.chatHighlights, times: true,
    badges: p.chatBadges, badgeLimit: p.chatBadgeLimit, subscriberBadges: undefined, colors: p.chatColors,
    deleted: p.chatDeleted, frames: p.chatFrames, modButtons: "off", modTimes: [],
    onMention: null, onReply: null, onDelete: null,
  }), [me, channel.slug, start, p.chatFriends, p.chatHighlights, p.chatBadges, p.chatBadgeLimit, p.chatColors, p.chatDeleted, p.chatFrames]);

  return (
    <section className="chat-pane chat-replay" aria-label={channel.name}>
      <header className="chat-head">
        <ToStreamer slug={channel.slug} name={channel.name}><Avatar src={channel.avatar} name={channel.name} size={34} /></ToStreamer>
        <div className="chat-identity">
          <h2>{t("Chat replay", "Sohbet tekrarı")}</h2>
          <div className="chat-subtitle">
            <span data-tip={channel.name}>{channel.name}</span>
            <span className="replay-time tnum">{fmtClock(position / 1000)}</span>
            {phase === "paused" && <span>{t("Paused", "Duraklatıldı")}</span>}
            {phase === "ended" && <span>{t("Ended", "Bitti")}</span>}
          </div>
        </div>
        <PanelButtons overlay={overlay} bottom={false} />
      </header>
      {available ? <MessageList actions={actions} {...list} /> : (
        <div className="chat-empty">{t("Chat replay unavailable for this video", "Bu video için sohbet tekrarı yok")}</div>
      )}
    </section>
  );
}

type Place = "only" | "top" | "bottom";

function ReadingControls() {
  const cards = usePref("streamerCards");
  const size = usePref("streamerFont");
  const paused = useChat((s) => s.paused);
  const { setPaused } = useRoom();
  const title = t("Message cards", "Kutucuklu mesajlar");
  return (
    <div className="reading-controls">
      <Button className="reading-cards" variant="quiet" icon="list" aria-label={title} aria-pressed={cards}
        data-tip={title} onClick={() => prefs.set({ streamerCards: !cards })}>
        <span>{title}</span>
      </Button>
      {cards && (
        <div className="reading-size tnum" role="group" aria-label={t("Card text size", "Kutucuk yazı boyutu")}>
          <IconButton variant="glyph" tip={t("Smaller text", "Yazıyı küçült")} disabled={size <= 14}
            onClick={() => prefs.set({ streamerFont: size - 1 })}>A−</IconButton>
          <output>{size} px</output>
          <IconButton variant="glyph" tip={t("Larger text", "Yazıyı büyüt")} disabled={size >= 30}
            onClick={() => prefs.set({ streamerFont: size + 1 })}>A+</IconButton>
        </div>
      )}
      <IconButton variant="glyph" icon={paused ? "play" : "pause"} active={paused}
        tip={paused ? t("Resume live chat", "Canlı sohbete dön") : t("Pause chat to read", "Okumak için sohbeti duraklat")}
        onClick={() => setPaused(!paused)} />
    </div>
  );
}

function ChatPane({ overlay, place, other, streamer }: { overlay: boolean; place: Place; other: string | null; streamer: boolean }) {
  const { tools, applyOwnBan, markDeleted } = useRoom();
  const multi = useRoute().name === "multi";
  const bottom = place === "bottom";
  const target = useChat((s) => s.target);
  const clip = useStore(player, (s) => s.source?.kind === "clip" && s.source.channel.slug === target?.slug);
  const modes = useChat((s) => s.modes);
  const status = useChat((s) => s.status);
  const me = useMe();
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const muted = useActiveMute(me?.username);
  const standing = useChatStanding();
  const moderator = !!standing && (standing.broadcaster || standing.moderator);
  const [, tick] = useState(0);
  const lock = chatLock(modes, standing, Date.now());
  const opensAt = lock?.kind === "followAge" ? lock.until : 0;
  useEffect(() => {
    if (!opensAt) return;
    const id = window.setTimeout(() => tick((n) => n + 1), Math.min(opensAt - Date.now() + 50, 2 ** 31 - 1));
    return () => window.clearTimeout(id);
  }, [opensAt]);
  const channelId = target?.channelId;
  useEffect(() => {
    if (standing && channelId) applyOwnBan(channelId, standing.ban);
  }, [standing, channelId, applyOwnBan]);
  const draft = useRef<((s: string) => void) | null>(null);

  useEffect(() => setReply(null), [target?.channelId]);

  const p = useStore(prefs, (s) => s);
  const tool = useStore(tools, (s) => s.tab);
  // Read the same channel cache as useChatTargetSync, including refreshed tier art.
  const { data: channel } = useQuery<Channel>(
    target ? `channel:${target.slug}` : null,
    () => api.channelGet(target!.slug),
    60_000,
  );
  const subscriberBadges = channel?.subscriberBadges;
  const actions = useMemo<MessageActions>(
    () => ({
      me: me?.username ?? null,
      slug: target?.slug ?? "",
      friends: p.chatFriends,
      highlights: p.chatHighlights,
      times: p.chatTimes,
      badges: p.chatBadges,
      badgeLimit: p.chatBadgeLimit,
      subscriberBadges,
      colors: p.chatColors,
      deleted: p.chatDeleted,
      onReply: me ? setReply : null,
      frames: p.chatFrames,
      modButtons: p.modButtons,
      modTimes: p.modTimes,
      onMention: (u) => draft.current?.(`@${u} `),
      onDelete: moderator && target ? (m) => {
        api.chatDelete(target.channelId, m.id).then(
          () => markDeleted(target.channelId, m.id),
          (e) => handleSessionError(e, t("Couldn't delete the message", "Mesaj silinemedi")),
        );
      } : null,
    }),
    [me, moderator, target, markDeleted, p.chatFriends, p.chatHighlights, p.chatTimes, p.chatBadges, p.chatBadgeLimit, subscriberBadges, p.chatColors, p.chatDeleted, p.chatFrames, p.modButtons, p.modTimes],
  );

  if (!target) return null;
  return (
    <section className="chat-pane" data-place={place} aria-label={target.name}>
      <header className="chat-head">
        {streamer && <PanelGrip id="chat" name={t("Chat", "Sohbet")} />}
        <div className="chat-portrait" data-state={status} data-tip={STATUS_TEXT[status] ?? t("Connected", "Bağlı")}>
          {streamer ? <Avatar src={channel?.avatar ?? null} name={target.name} size={34} />
            : <ToStreamer slug={target.slug} name={target.name}><Avatar src={channel?.avatar ?? null} name={target.name} size={34} /></ToStreamer>}
        </div>
        <div className="chat-identity">
          <h2>{tool ? t("Chat tools", "Sohbet araçları") : place === "only" ? t("Stream chat", "Yayın sohbeti") : target.name}</h2>
          <div className="chat-subtitle" role="status">
            {status === "connected" && place === "only" && !streamer
              ? <button type="button" className="chat-streamer" data-tip={t("Go to channel", "Kanala git")} onClick={() => openStreamer(target.slug)}>{target.name}</button>
              : <span data-tip={target.name}>{status !== "connected" ? STATUS_TEXT[status] : place === "only" ? target.name : t("Connected", "Bağlı")}</span>}
            {status === "connected" && channel?.verified && <Verified size={14} />}
            <ModeIcons modes={modes} />
          </div>
        </div>
        {streamer && !tool && <ReadingControls />}
        {!tool && !bottom && (
          <IconButton
            variant="glyph"
            icon="sliders"
            tip={p.chatQuiet ? t("Show repeats and emote walls", "Tekrarları ve emote dizilerini göster") : t("Quiet chat · Hide repeats and emote walls", "Sade sohbet · Tekrarları ve emote dizilerini gizle")}
            active={p.chatQuiet}
            onClick={() => prefs.set({ chatQuiet: !p.chatQuiet })}
          />
        )}
        <IconButton
          variant="glyph"
          icon={tool ? "chat" : "stats"}
          tip={tool ? t("Back to messages", "Mesajlara dön") : t("Chat tools", "Sohbet araçları")}
          active={!!tool}
          onClick={() => tools.set({ tab: tool ? null : "log", user: null })}
        />
        {multi && !bottom && <SplitButton other={other} />}
        {!streamer && !multi && !clip && place === "only" && (
          <IconButton
            className="streamer-enter"
            variant="glyph"
            icon="fullscreen"
            tip={t("Streamer mode · Full chat and links without video", "Yayıncı modu · Video olmadan tam sohbet ve bağlantılar")}
            onClick={() => enterStreamer(target.slug)}
          />
        )}
        <PanelButtons overlay={overlay} bottom={bottom} streamer={streamer} />
      </header>
      {p.chatGifters && !tool && place === "only" && <GiftLeaders slug={target.slug} />}
      {p.chatPinned && !tool && <Pinned actions={actions} />}
      {tool ? <ChatTools slug={target.slug} /> : <List actions={actions} personal={p.chatComposer ? muted?.at : undefined} />}
      {p.chatComposer && <Composer
        muted={muted}
        lock={lock}
        name={target.name}
        key={target.channelId}
        channelId={target.channelId}
        slug={target.slug}
        modes={modes}
        reply={reply}
        setReply={setReply}
        moderator={moderator}
        draftRef={draft}
      />}
    </section>
  );
}

function PanelButtons({ overlay, bottom, streamer = false }: { overlay: boolean; bottom: boolean; streamer?: boolean }) {
  const cinema = useCinema();
  const side = usePref("chatSide");
  return (
    <>
      {cinema && (
        <IconButton
          variant="glyph"
          icon={overlay ? "theater" : "mini"}
          tip={overlay ? t("Move chat beside video", "Videonun yanına al") : t("Show chat over video", "Videonun üstüne al")}
          onClick={() => prefs.set({ theaterChat: overlay ? "side" : "overlay" })}
        />
      )}
      {bottom ? (
        <IconButton variant="glyph" icon="x" tip={t("Close this chat", "Bu sohbeti kapat")} onClick={() => setSplit(null)} />
      ) : (
        <>
          <IconButton
            variant="glyph"
            icon="settings"
            tip={t("Chat settings", "Sohbet ayarları")}
            aria-keyshortcuts={streamer ? "Control+," : undefined}
            data-popover-anchor=""
            onClick={(e) => openSettings(e.currentTarget, "chat")}
          />
          {!streamer && (
            <IconButton
              variant="glyph"
              icon={side === "left" ? "back" : "forward"}
              tip={t("Hide chat", "Sohbeti gizle")}
              tipKey="C"
              onClick={toggleChat}
            />
          )}
        </>
      )}
    </>
  );
}
