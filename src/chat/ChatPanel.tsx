import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, toApiError } from "../api/commands";
import type { Channel, ChatMessage, ChatModes, Emote, EmoteSet } from "../api/types";
import { fmtSpan } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { auth, handleSessionError, signIn, useMe } from "../state/auth";
import { openSettings } from "../shell/panels";
import { chat, retryChat, setChatTarget, setPaused, useChat } from "../state/chat";
import { chatTools } from "../state/chatTools";
import { isFiltered, isMention } from "../state/mentions";
import { quietRows } from "./quiet";
import { prefs, usePref } from "../state/prefs";
import { toggleChat, useCinema } from "../state/view";
import { player } from "../state/player";
import { useRoute } from "../state/router";
import { toast } from "../state/toasts";
import { Avatar, ErrorState, IconButton, Skel, Verified } from "../ui/common";
import { Icon } from "../ui/Icon";
import { BadgeRow } from "./Badges";
import { ChatTools } from "./ChatTools";
import { EmotePicker } from "./EmotePicker";
import { GiftLeaders } from "./GiftLeaders";
import { MessageRow, plainText, Tokens, type MessageActions } from "./Message";

const MAX_LEN = 500;

/** Chat follows the open channel page; elsewhere it follows the playing channel. */
export function useChatTargetSync() {
  const route = useRoute();
  const playing = useStore(player, (s) => s.source?.channel ?? null);
  const slug = route.name === "channel" ? route.slug : (playing?.slug ?? null);
  const { data } = useQuery<Channel>(slug ? `channel:${slug}` : null, () => api.channelGet(slug!), 60_000);
  const ready = data && data.slug === slug ? data : null;
  useEffect(() => {
    if (!slug) setChatTarget(null);
    else if (ready)
      setChatTarget({
        channelId: ready.id,
        chatroomId: ready.chatroomId,
        slug: ready.slug,
        name: ready.name,
        modes: ready.chatModes,
      });
  }, [slug, ready]);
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
          <Tokens tokens={m.tokens} />
        </div>
      )}
    </div>
  );
}

function List({ actions }: { actions: MessageActions }) {
  const all = useChat((s) => s.rows);
  const users = usePref("chatMutedUsers");
  const words = usePref("chatMutedWords");
  const bots = usePref("chatHideBots");
  const commands = usePref("chatHideCommands");
  const notices = usePref("chatNotices");
  const quiet = usePref("chatQuiet");
  const filtered = useMemo(() => {
    const f = { users, words, bots, commands };
    if (!users.length && !words.length && !bots && !commands && notices) return all;
    return all.filter((r) => (r.kind === "sys" ? notices || !!r.link : !isFiltered(r.m, f)));
  }, [all, users, words, bots, commands, notices]);
  const rows = useMemo(() => {
    if (!quiet) return filtered;
    const me = actions.me?.toLowerCase();
    return quietRows(filtered, m => {
      const name = m.user.username.toLowerCase();
      return name === me || actions.friends.includes(name) || isMention(m, actions.me)
        || m.badges.some(b => b.type === "moderator" || b.type === "broadcaster");
    });
  }, [filtered, quiet, actions]);
  const pending = useChat((s) => s.pending.length);
  const paused = useChat((s) => s.paused);
  const history = useChat((s) => s.history);
  const historyError = useChat((s) => s.historyError);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const intent = useRef(0);

  const toBottom = useCallback(() => {
    const el = scroller.current;
    if (el && !chat.get().paused) el.scrollTop = el.scrollHeight;
  }, []);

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
          {history === "ready" && rows.length === 0 && <div className="chat-empty">{t("No messages yet", "Henüz mesaj yok")}</div>}
          {rows.map((r) => (
            <MessageRow key={r.id} row={r} actions={actions} />
          ))}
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
            : t("Jump to bottom", "En alta in")}
        </button>
      )}
    </div>
    </>
  );
}

function encode(text: string, sets: EmoteSet[] | undefined): string {
  if (!sets) return text;
  const byName = new Map<string, Emote>();
  for (const s of sets) for (const e of s.emotes) if (!byName.has(e.name)) byName.set(e.name, e);
  return text.replace(/\S+/g, (w) => {
    const e = byName.get(w);
    return e ? `[emote:${e.id}:${e.name}]` : w;
  });
}

function Composer({
  channelId,
  slug,
  modes,
  reply,
  clearReply,
  draftRef,
}: {
  channelId: number;
  slug: string;
  modes: ChatModes | null;
  reply: ChatMessage | null;
  clearReply: () => void;
  draftRef: React.RefObject<((s: string) => void) | null>;
}) {
  const me = useMe();
  const ready = useStore(auth, (s) => s.ready);
  const busy = useStore(auth, (s) => s.signingIn);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [picker, setPicker] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const pickerBtn = useRef<HTMLButtonElement>(null);
  const emotes = useQuery<EmoteSet[]>(`emotes:${slug}`, () => api.channelEmotes(slug), 10 * 60_000);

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

  const closePicker = useCallback(() => setPicker(false), []);

  if (!ready) return <div className="composer composer-off" />;
  const send = async () => {
    if (!me) {
      if (!busy) void signIn();
      return;
    }
    const content = encode(text.trim(), emotes.data);
    if (!content || sending || cooldown > 0) return;
    if (Array.from(content).length > MAX_LEN) {
      toast(t(`Your message exceeds ${MAX_LEN} characters including emote codes.`, `Emote kodlarıyla birlikte mesaj ${MAX_LEN} karakteri geçiyor.`));
      return;
    }
    setSending(true);
    try {
      await api.chatSend(channelId, content, reply?.id);
      if (!input.current) return;
      setText((current) => current === text ? "" : current);
      if (reply) clearReply();
      if (modes?.slow) setCooldown(modes.slow);
    } catch (e) {
      const err = toApiError(e);
      if (err.kind === "rateLimited") toast(t("You're sending messages too fast. Wait a moment.", "Çok hızlı yazıyorsun, biraz bekle."));
      else if (err.kind === "blocked" || err.kind === "invalid") {
        const detail = err.message.toLowerCase();
        if (detail.includes("follower")) toast(t("Only followers can chat in this channel.", "Bu kanalda yalnızca takipçiler yazabilir."));
        else if (detail.includes("subscriber")) toast(t("Only subscribers can chat in this channel.", "Bu kanalda yalnızca aboneler yazabilir."));
        else if (detail.includes("emote")) toast(t("Check this channel's emote restrictions.", "Kanalın emote kısıtlamalarını kontrol et."));
        else if (detail.includes("slow")) toast(t("Slow mode is on. Wait a moment.", "Yavaş mod açık. Biraz bekle."));
        else if (detail.includes("banned")) toast(t("You can't send messages in this channel.", "Bu kanalda mesaj gönderme iznin yok."));
        else toast(t("Kick rejected your message. It's still in your draft.", "Kick mesajı reddetti. Mesajın taslakta kaldı."));
      } else handleSessionError(err, t("Couldn't send message", "Mesaj gönderilemedi"));
    } finally {
      setSending(false);
      input.current?.focus();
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
      {picker && (
        <EmotePicker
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
            setPicker(false);
            el.focus();
            requestAnimationFrame(() => el.setSelectionRange(left.length, left.length));
          }}
        />
      )}
      {reply && (
        <div className="composer-reply">
          <Icon name="reply" size={12} />
          <span className="composer-reply-text">
            <b>@{reply.user.username}</b> {plainText(reply.tokens)}
          </span>
          <button type="button" className="composer-reply-x" aria-label={t("Cancel reply", "Yanıtı iptal et")} onClick={clearReply}>
            <Icon name="x" size={12} />
          </button>
        </div>
      )}
      <div className="composer-box">
        <input
          ref={input}
          className="composer-input"
          value={text}
          maxLength={MAX_LEN}
          placeholder={placeholder}
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            } else if (e.key === "Escape") {
              if (reply) clearReply();
              else input.current?.blur();
            }
          }}
        />
        {text.length > MAX_LEN - 80 && <span className="composer-count tnum">{MAX_LEN - text.length}</span>}
        <IconButton
          ref={pickerBtn}
          variant="glyph"
          icon="smile"
          tip={t("Choose an emote", "Emote seç")}
          active={picker}
          onClick={() => setPicker(!picker)}
        />
        <IconButton
          variant="glyph"
          icon={me ? "send" : "login"}
          tip={me ? t("Send", "Gönder") : t("Sign in to chat", "Sohbet için giriş yap")}
          tipKey="Enter"
          disabled={me ? !text.trim() || sending || cooldown > 0 : busy}
          onClick={() => void send()}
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

/** Drag to resize chat; double-click returns to the automatic width. */
function ResizeEdge({ side }: { side: "left" | "right" }) {
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    const panel = e.currentTarget.parentElement;
    if (!panel || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const from = e.clientX;
    const width = panel.offsetWidth;
    const el = e.currentTarget;
    let next = width;
    const move = (ev: PointerEvent) => {
      const d = side === "right" ? from - ev.clientX : ev.clientX - from;
      next = Math.round(Math.min(640, Math.max(260, width + d)));
      panel.style.setProperty("--chat", `${next}px`);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      if (next !== width) prefs.set({ chatWidth: next });
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("lostpointercapture", up, { once: true });
  };
  return <div className="chat-edge" onPointerDown={down} onDoubleClick={() => prefs.set({ chatWidth: 0 })} />;
}

export function ChatPanel({ overlay }: { overlay: boolean }) {
  const cinema = useCinema();
  const target = useChat((s) => s.target);
  const modes = useChat((s) => s.modes);
  const status = useChat((s) => s.status);
  const me = useMe();
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const draft = useRef<((s: string) => void) | null>(null);

  useEffect(() => setReply(null), [target?.channelId]);

  const p = useStore(prefs, (s) => s);
  const tool = useStore(chatTools, (s) => s.tab);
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
      subscriberBadges,
      colors: p.chatColors,
      deleted: p.chatDeleted,
      onReply: me ? setReply : null,
      onMention: (u) => draft.current?.(`@${u} `),
    }),
    [me, target?.slug, p.chatFriends, p.chatHighlights, p.chatTimes, p.chatBadges, subscriberBadges, p.chatColors, p.chatDeleted],
  );

  if (!target) return null;
  return (
    <aside
      className="chat"
      aria-label={t("Chat", "Sohbet")}
      data-density={p.chatDensity}
      data-stripes={p.chatStripes ? "" : undefined}
      data-overlay={overlay ? "" : undefined}
      style={
        {
          "--chat-font": `${p.chatFont}px`,
          ...(p.chatFontFamily ? { "--chat-family": `${JSON.stringify(p.chatFontFamily)}, var(--font)` } : {}),
          "--chat-emote": `${p.chatEmote}px`,
          ...(p.chatWidth ? { "--chat": `${p.chatWidth}px` } : {}),
          ...(overlay ? { "--overlay": String(p.overlayOpacity) } : {}),
        } as React.CSSProperties
      }
    >
      <ResizeEdge side={p.chatSide} />
      <header className="chat-head">
        <div className="chat-portrait" data-state={status} data-tip={STATUS_TEXT[status] ?? t("Connected", "Bağlı")}>
          <Avatar src={channel?.avatar ?? null} name={target.name} size={34} />
        </div>
        <div className="chat-identity">
          <h2>{tool ? t("Chat tools", "Sohbet araçları") : t("Stream chat", "Yayın sohbeti")}</h2>
          <div className="chat-subtitle" role="status">
            <span data-tip={target.name}>{status === "connected" ? target.name : STATUS_TEXT[status]}</span>
            {status === "connected" && channel?.verified && <Verified size={14} />}
            <ModeIcons modes={modes} />
          </div>
        </div>
        {!tool && (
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
          onClick={() => chatTools.set({ tab: tool ? null : "log", user: null })}
        />
        {cinema && (
          <IconButton
            variant="glyph"
            icon={overlay ? "theater" : "mini"}
            tip={overlay ? t("Move chat beside video", "Videonun yanına al") : t("Show chat over video", "Videonun üstüne al")}
            onClick={() => prefs.set({ theaterChat: overlay ? "side" : "overlay" })}
          />
        )}
        <IconButton
          variant="glyph"
          icon="settings"
          tip={t("Chat settings", "Sohbet ayarları")}
          data-popover-anchor=""
          onClick={(e) => openSettings(e.currentTarget, "chat")}
        />
        <IconButton
          variant="glyph"
          icon={p.chatSide === "left" ? "back" : "forward"}
          tip={t("Hide chat", "Sohbeti gizle")}
          tipKey="C"
          onClick={toggleChat}
        />
      </header>
      {p.chatGifters && !tool && <GiftLeaders slug={target.slug} />}
      {p.chatPinned && !tool && <Pinned actions={actions} />}
      {tool ? <ChatTools slug={target.slug} /> : <List actions={actions} />}
      {p.chatComposer && <Composer
        key={target.channelId}
        channelId={target.channelId}
        slug={target.slug}
        modes={modes}
        reply={reply}
        clearReply={() => setReply(null)}
        draftRef={draft}
      />}
    </aside>
  );
}
