import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { api } from "../api/commands";
import type { Channel } from "../api/types";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { VideoSurface } from "../shell/VideoSurface";
import { RoomContext, useRooms, type Room } from "../state/chat";
import { carry, setDeck, startCarry, togglePanel, useDeck } from "../state/deck";
import { has, PANELS, PRESETS, rects, resize, type Deck as Layout, type PanelId, type Rect } from "../state/deckLayout";
import { playLive, setPodcast, usePlayer } from "../state/player";
import { prefs, usePref } from "../state/prefs";
import { Button, IconButton } from "../ui/common";
import { Switch } from "../ui/form";
import { Icon, type IconName } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { ChatPanel } from "./ChatPanel";
import { Log, Moderation, People, Stats } from "./ChatTools";
import { EventsPanel } from "./EventStrip";
import { requestKey } from "../state/chatLinks";
import { ClearQueue, RequestList } from "./LinkQueue";
import { RedemptionCount, Redemptions } from "./Redemptions";
import { PanelGrip } from "./PanelGrip";
import "./deck.css";

const INFO: Record<PanelId, { name: string; icon: IconName; about: string }> = {
  chat: { name: t("Chat", "Sohbet"), icon: "chat", about: t("Always open", "Her zaman açık") },
  songs: { name: t("Song requests", "Şarkı istekleri"), icon: "music", about: t("Music links, !sr and song rewards", "Müzik bağlantıları, !istek ve şarkı ödülleri") },
  rewards: { name: t("Reward requests", "Ödül talepleri"), icon: "gift", about: t("Accept or reject channel-point rewards", "Kanal puanı ödüllerini onayla ya da reddet") },
  links: { name: t("Links", "Bağlantılar"), icon: "link", about: t("Every link shared in chat", "Sohbette paylaşılan tüm bağlantılar") },
  events: { name: t("Channel events", "Kanal etkinlikleri"), icon: "bell", about: t("Follows, subs, gifts, KICKs, raids", "Takip, abonelik, hediye, KICKs, baskın") },
  video: { name: t("Stream", "Yayın görüntüsü"), icon: "tv", about: t("Watch the stream here", "Yayını burada izle") },
  mod: { name: t("Moderation", "Moderasyon"), icon: "ban", about: t("Chat modes, bans and timeouts, rules", "Sohbet modları, ban ve susturmalar, kurallar") },
  log: { name: t("Message search", "Mesaj arama"), icon: "search", about: t("Search and filter messages", "Mesajlarda ara ve süz") },
  people: { name: t("People", "Topluluk"), icon: "users", about: t("Who is chatting, by role", "Role göre sohbette yazanlar") },
  stats: { name: t("Chat stats", "Sohbet istatistikleri"), icon: "stats", about: t("Message rate, top chatters, emotes", "Mesaj hızı, en çok yazanlar, emote’lar") },
};

const LAYOUTS: { name: string; deck: Layout }[] = [
  { name: t("Streamer", "Yayıncı"), deck: PRESETS.streamer },
  { name: t("Full desk", "Tam masa"), deck: PRESETS.full },
  { name: t("Moderator", "Moderatör"), deck: PRESETS.moderator },
  { name: t("Chat only", "Yalnız sohbet"), deck: PRESETS.chat },
];

/** A layout in miniature, so a choice shows what it does. */
function Miniature({ deck }: { deck: Layout }) {
  return (
    <span className="deck-mini" aria-hidden="true">
      {deck.map((c, i) => (
        <span key={i} style={{ flexGrow: c.w }}>{c.panels.map((p) => <i key={p.id} data-chat={p.id === "chat" ? "" : undefined} style={{ flexGrow: p.h }} />)}</span>
      ))}
    </span>
  );
}

function PanelPicker({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const deck = useDeck();
  return (
    <Popover anchor={anchor} onClose={onClose} side="bottom" className="deck-picker" label={t("Panels", "Paneller")}>
      <div className="deck-layouts">
        {LAYOUTS.map((l) => (
          <button key={l.name} type="button" onClick={() => setDeck(l.deck)}><Miniature deck={l.deck} />{l.name}</button>
        ))}
      </div>
      <ul>
        {PANELS.filter((id) => id !== "chat").map((id) => (
          <li key={id}>
            <Icon name={INFO[id].icon} size={16} />
            <div><b>{INFO[id].name}</b><span>{INFO[id].about}</span></div>
            <Switch on={has(deck, id)} label={INFO[id].name} onChange={() => togglePanel(id)} />
          </li>
        ))}
      </ul>
      <p>{t("Drag a panel by its header to move it, and the lines between panels to resize.", "Paneli başlığından sürükleyerek taşı, aradaki çizgilerden boyutlandır.")}</p>
    </Popover>
  );
}

/** Which panels are open; sits in streamer mode's bar. */
export function PanelsButton() {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button ref={button} type="button" className="btn btn-secondary" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="grid" size={14} />{t("Panels", "Paneller")}
      </button>
      {open && button.current && <PanelPicker anchor={button.current} onClose={close} />}
    </>
  );
}

function Video({ slug }: { slug: string }) {
  const { data: ch } = useQuery<Channel>(`channel:${slug}`, () => api.channelGet(slug), 60_000);
  const playing = usePlayer((s) => s.source?.channel.slug === slug);
  const podcast = usePref("podcast");
  if (playing && podcast) return <div className="deck-idle"><Button icon="film" onClick={() => setPodcast(false)}>{t("Show the picture", "Görüntüyü aç")}</Button></div>;
  if (playing) return <VideoSurface slot="stage" className="deck-video" />;
  return (
    <div className="deck-idle">
      {ch?.live ? <Button variant="primary" icon="play" onClick={() => playLive(ch)}>{t("Watch live", "Yayını izle")}</Button>
        : <p>{ch ? t("The channel is offline", "Yayın şu an kapalı") : "…"}</p>}
    </div>
  );
}

function Count({ room, song }: { room: Room; song: boolean }) {
  const n = useStore(room.links, (s) => new Set(s.entries.filter((e) => song ? e.song && !e.opened : e.url !== null).map(requestKey)).size);
  return n > 0 && <span className="panel-count tnum">{fmtInt(n)}</span>;
}

function Body({ id, slug, room }: { id: Exclude<PanelId, "chat">; slug: string; room: Room }): ReactNode {
  switch (id) {
    case "songs": return <RequestList room={room} slug={slug} song />;
    case "rewards": return <Redemptions slug={slug} />;
    case "links": return <RequestList room={room} slug={slug} song={false} />;
    case "events": return <EventsPanel room={room} slug={slug} />;
    case "video": return <Video slug={slug} />;
    case "mod": return <div className="chat-tools"><Moderation slug={slug} /></div>;
    case "log": return <div className="chat-tools"><Log slug={slug} /></div>;
    case "people": return <div className="chat-tools"><People slug={slug} /></div>;
    case "stats": return <div className="chat-tools"><Stats slug={slug} /></div>;
  }
}

function Panel({ id, at, slug, room }: { id: PanelId; at: Rect; slug: string | undefined; room: Room }) {
  const landing = useStore(carry, (s) => (s.over?.id === id ? s.over.side : null));
  const carried = useStore(carry, (s) => s.id === id);
  const { name, icon } = INFO[id];
  const style: CSSProperties = { left: `${at.x}%`, top: `${at.y}%`, width: `${at.w}%`, height: `${at.h}%` };
  return (
    <div className="deck-panel" data-panel={id} data-carried={carried ? "" : undefined} style={style}>
      {id === "chat" ? <ChatPanel overlay={false} streamer /> : (
        <section aria-label={name}>
          <header onPointerDown={(e) => {
            if (!(e.target as Element).closest("button")) startCarry(e, id);
          }}>
            <PanelGrip id={id} name={name} />
            <Icon name={icon} size={15} />
            <h2>{name}</h2>
            {(id === "songs" || id === "links") && <><Count room={room} song={id === "songs"} /><ClearQueue room={room} song={id === "songs"} /></>}
            {id === "rewards" && slug && <RedemptionCount slug={slug} />}
            <IconButton variant="glyph" icon="x" tip={t("Close panel", "Paneli kapat")} onClick={() => togglePanel(id)} />
          </header>
          {slug && <Body id={id} slug={slug} room={room} />}
        </section>
      )}
      {landing && <div className="deck-landing" data-side={landing} />}
    </div>
  );
}

const MIN_WIDTH = 230;
const MIN_HEIGHT = 130;

/** The line between two columns or two panels: drag it, or use the arrow keys. */
function Edge({ x, y, at }: { x: number; y: number | null; at: Rect }) {
  const upright = y === null;
  const move = (el: HTMLElement, from: Layout, px: number) => {
    const box = el.parentElement!;
    const size = upright ? box.clientWidth : box.clientHeight;
    setDeck(resize(from, x, y, (px / size) * 100, ((upright ? MIN_WIDTH : MIN_HEIGHT) / size) * 100));
  };
  return (
    <div className="deck-edge" role="separator" tabIndex={0} aria-orientation={upright ? "vertical" : "horizontal"}
      aria-label={t("Resize panels", "Panelleri boyutlandır")} data-upright={upright ? "" : undefined}
      style={{ left: `${at.x}%`, top: `${at.y}%`, ...(upright ? { height: `${at.h}%` } : { width: `${at.w}%` }) }}
      onPointerDown={(e) => {
        const el = e.currentTarget;
        const from = prefs.get().deck;
        const start = upright ? e.clientX : e.clientY;
        el.setPointerCapture(e.pointerId);
        const drag = (ev: PointerEvent) => move(el, from, (upright ? ev.clientX : ev.clientY) - start);
        el.addEventListener("pointermove", drag);
        el.addEventListener("lostpointercapture", () => el.removeEventListener("pointermove", drag), { once: true });
      }}
      onKeyDown={(e) => {
        const by = e.key === (upright ? "ArrowLeft" : "ArrowUp") ? -24 : e.key === (upright ? "ArrowRight" : "ArrowDown") ? 24 : 0;
        if (!by) return;
        e.preventDefault();
        move(e.currentTarget, prefs.get().deck, by);
      }} />
  );
}

export function Deck() {
  const [room] = useRooms();
  const slug = useStore(room.chat, (s) => s.target?.slug);
  const carrying = useStore(carry, (s) => s.id !== null);
  const { panels, edges } = rects(useDeck());
  // From here on this channel's queue and events are kept on disk.
  useEffect(() => room.keep(), [room, slug]);
  return (
    <RoomContext.Provider value={room}>
      <main className="deck" data-carrying={carrying ? "" : undefined}>
        {PANELS.map((id) => {
          const at = panels.get(id);
          return at && <Panel key={id} id={id} at={at} slug={slug} room={room} />;
        })}
        {edges.map((e) => <Edge key={`${e.x}:${e.y}`} {...e} />)}
      </main>
    </RoomContext.Provider>
  );
}
