import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api } from "../api/commands";
import type { Channel } from "../api/types";
import { fmtClock, fmtInt, uptime } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { WindowControls } from "../shell/TopBar";
import { useRooms, type Room } from "../state/chat";
import { exitStreamer } from "../state/view";
import { Avatar, Button, useNow } from "../ui/common";
import { Icon, type IconName } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { useStanding } from "./role";
import { StreamInfoPanel } from "./StreamInfoPanel";

const hm = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });

/** Messages in the last whole minute; until one has passed, the ones so far. */
function rate(room: Room) {
  const { minutes, since } = room.log;
  const now = Math.floor((Date.now() - since) / 60_000);
  return minutes[now === 0 ? 0 : now - 1] ?? 0;
}

function useSession(room: Room) {
  useStore(room.logVersion, (s) => s.v);
  useNow(15_000);
  const totals = useStore(room.events, (s) => s.totals);
  const since = useStore(room.events, (s) => s.since);
  const waiting = useStore(room.links, (s) => s.entries.filter((e) => e.song && !e.opened).length);
  return { totals, since, waiting, rate: rate(room), messages: room.log.total, people: room.log.people.size };
}

function SessionPanel({ room, anchor, onClose }: { room: Room; anchor: HTMLElement; onClose: () => void }) {
  const { totals, since, waiting, messages, people } = useSession(room);
  const [confirm, setConfirm] = useState(false);
  const title = t("This session", "Bu oturum");
  const rows: [IconName, string, number, string?][] = [
    ["heartFill", t("New followers", "Yeni takipçi"), totals.follows, "follow"],
    ["star", t("Subscriptions", "Abonelik"), totals.subs, "sub"],
    ["gift", t("Gifted subs", "Hediye abonelik"), totals.gifts, "gift"],
    ["kick", "KICKs", totals.kicks, "kicks"],
    ["users", t("Raids", "Baskın"), totals.raids, "raid"],
    ["chat", t("Messages seen", "Görülen mesaj"), messages],
    ["user", t("People chatting", "Sohbette yazan"), people],
    ["music", t("Songs waiting", "Bekleyen şarkı"), waiting],
  ];
  return (
    <Popover anchor={anchor} onClose={onClose} side="bottom" className="session" label={title}>
      <header><h2>{title}</h2><span className="tnum">{t(`since ${hm.format(since)}`, `${hm.format(since)}'dan beri`)}</span></header>
      <dl>{rows.map(([icon, name, n, kind]) => (
        <div key={name} data-kind={kind}><dt><Icon name={icon} size={16} />{name}</dt><dd className="tnum">{fmtInt(n)}</dd></div>
      ))}</dl>
      <footer>
        <p>{t("Kept for 10 hours, even if KickFlex closes.", "KickFlex kapansa bile 10 saat saklanır.")}</p>
        <Button variant="secondary" data-confirm={confirm ? "" : undefined} onBlur={() => setConfirm(false)} onClick={() => {
          if (confirm) room.startSession();
          setConfirm(!confirm);
        }}>{confirm ? t("Reset events and counts?", "Etkinlik ve sayılar sıfırlansın mı?") : t("Start over", "Yeni oturum")}</Button>
      </footer>
    </Popover>
  );
}

function Stat({ icon, kind, n, name }: { icon: IconName; kind?: string; n: number; name: string }) {
  return <span className="ses-stat" data-kind={kind} data-zero={n ? undefined : ""}><Icon name={icon} size={16} /><b key={n} className="tnum">{fmtInt(n)}</b><span>{name}</span></span>;
}

function Session({ room }: { room: Room }) {
  const { totals, rate } = useSession(room);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  return (
    <>
      <button type="button" className="ses" aria-haspopup="dialog" aria-expanded={!!anchor} data-tip={t("This session", "Bu oturum")} data-tip-side="bottom"
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        <Stat icon="heartFill" kind="follow" n={totals.follows} name={t("follows", "takip")} />
        <Stat icon="star" kind="sub" n={totals.subs} name={t("subs", "abone")} />
        <Stat icon="gift" kind="gift" n={totals.gifts} name={t("gifts", "hediye")} />
        <Stat icon="kick" kind="kicks" n={totals.kicks} name="KICKs" />
        <Stat icon="chat" n={rate} name={t("msg/min", "mesaj/dk")} />
      </button>
      {anchor && <SessionPanel room={room} anchor={anchor} onClose={close} />}
    </>
  );
}

function OnAir({ room }: { room: Room }) {
  const slug = useStore(room.chat, (s) => s.target?.slug ?? null);
  const status = useStore(room.chat, (s) => s.status);
  const { data: ch, reload } = useQuery<Channel>(slug ? `channel:${slug}` : null, () => api.channelGet(slug!), 60_000);
  const now = useNow(1000);
  const standing = useStanding(ch ? { id: ch.id, slug: ch.slug } : null).data;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const staff = !!standing && (standing.broadcaster || standing.moderator);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) reload();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [reload]);
  const live = ch?.live;
  const broken = status !== "connected";
  return (
    <div className="onair">
      <Avatar src={ch?.avatar ?? null} name={ch?.name ?? slug ?? "?"} size={30} />
      <div>
        <strong>{ch?.name ?? slug}</strong>
        <span className="onair-facts tnum">
          {live ? <><i>{t("LIVE", "CANLI")}</i><span data-tip={uptime(live.startedAt, now)}>{fmtClock((now - Date.parse(live.startedAt)) / 1000)}</span><span><Icon name="eye" size={13} />{fmtInt(live.viewers)}</span></>
            : <span>{ch ? t("Offline", "Yayın kapalı") : "…"}</span>}
        </span>
      </div>
      {ch && staff && (
        <button type="button" className="onair-edit" aria-haspopup="dialog" aria-expanded={!!anchor} aria-label={t("Stream info", "Yayın bilgisi")}
          data-tip={t("Title, category, subscribers and ads", "Başlık, kategori, abone ve reklam")} data-tip-side="bottom"
          onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}><Icon name="sliders" size={15} /><span>{t("Stream info", "Yayın bilgisi")}</span></button>
      )}
      {ch && anchor && <StreamInfoPanel ch={ch} owner={!!standing?.broadcaster} anchor={anchor} onClose={close} />}
      {broken && (
        <button type="button" className="onair-broken" onClick={() => room.retryChat()} data-tip={t("Messages missed meanwhile are fetched once chat is back.", "Bu sırada kaçan mesajlar bağlantı gelince alınır.")} data-tip-side="bottom">
          <Icon name="wifiOff" size={14} />{status === "offline" ? t("Chat offline · Retry", "Sohbet kapalı · Yeniden dene") : t("Connecting to chat", "Sohbete bağlanıyor")}
        </button>
      )}
    </div>
  );
}

export function StreamerBar({ children }: { children: ReactNode }) {
  const [room] = useRooms();
  const exit = t("Exit", "Çık");
  return (
    <header className="topbar streamer-bar" data-tauri-drag-region>
      <OnAir room={room} />
      <Session room={room} />
      <div className="streamer-end" data-tauri-drag-region>
        {children}
        <Button icon="logout" onClick={exitStreamer} aria-label={t("Exit streamer mode", "Yayıncı modundan çık")} aria-keyshortcuts="Escape"
          data-tip={t("Exit streamer mode", "Yayıncı modundan çık")} data-tip-key="Esc" data-tip-side="bottom"><span>{exit}</span></Button>
        <WindowControls />
      </div>
    </header>
  );
}
