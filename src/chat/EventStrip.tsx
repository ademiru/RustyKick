import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "../api/commands";
import { fmtInt } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { openUser } from "../shell/panels";
import { signIn, useMe } from "../state/auth";
import { useRooms, type Room } from "../state/chat";
import type { StreamEvent } from "../state/chatEvents";
import { prefs, usePref } from "../state/prefs";
import { EmptyState } from "../ui/common";
import { Segmented } from "../ui/form";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { ACTIVITY_ICON, activityText, someone, withoutEmoteCodes } from "./activity";
import { useStanding } from "./role";
import "./eventStrip.css";

const hm = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
const hms = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const title = t("Channel events", "Kanal etkinlikleri");
/** A flood of gifts must not pile up; the panel has them all. */
const MAX_AFLOAT = 30;
const GAP = 40;
const COUNT_EVERY = 20_000;

type Kind = StreamEvent["a"]["kind"];
const FILTERS: { label: string; kinds: Kind[] | null }[] = [
  { label: t("All", "Tümü"), kinds: null },
  { label: t("Follows", "Takip"), kinds: ["follow"] },
  { label: t("Subs", "Abonelik"), kinds: ["sub", "resub", "gift"] },
  { label: "KICKs", kinds: ["kicks"] },
  { label: t("Raids", "Baskın"), kinds: ["raid"] },
];

const isCount = ({ a }: StreamEvent) => a.kind === "follow" && !a.user;
const countText = ({ a }: StreamEvent) => {
  const n = fmtInt(a.amount ?? 0);
  return t(a.amount === 1 ? "1 new follower" : `${n} new followers`, `${n} yeni takipçi`);
};

function useStaff(room: Room) {
  const id = useStore(room.chat, (s) => s.target?.channelId);
  const slug = useStore(room.chat, (s) => s.target?.slug);
  const standing = useStanding(id && slug ? { id, slug } : null).data;
  return !!standing && (standing.broadcaster || standing.moderator);
}

/** Kick names followers only to the channel's staff; for everyone else the rising count stands in. */
function useFollowerCount(room: Room) {
  const slug = useStore(room.chat, (s) => s.target?.slug);
  const staff = useStaff(room);
  useEffect(() => {
    if (!slug || staff) return;
    let alive = true;
    let timer = 0;
    const check = async () => {
      // Minimised, it can wait: the next look catches up.
      const channel = document.hidden ? null : await api.channelGet(slug).catch(() => null);
      if (!alive) return;
      if (channel) room.countFollowers(channel.followers, Date.now());
      timer = window.setTimeout(check, COUNT_EVERY);
    };
    void check();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [room, slug, staff]);
  return staff;
}

/** Everything afloat keeps its distance, so a queue waiting off the edge speeds all of them up. */
function pace(lane: Element) {
  const last = lane.lastElementChild;
  const behind = last ? (last.getBoundingClientRect().right - lane.getBoundingClientRect().left) / lane.clientWidth : 1;
  for (const a of lane.getAnimations({ subtree: true })) a.playbackRate = Math.min(3, Math.max(1, behind));
}

/** Appears at the right edge, drifts to the left and is gone after the chosen time. */
function Floating({ event, onDone }: { event: StreamEvent; onDone: (id: string) => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const lane = el.parentElement!;
    const time = prefs.get().streamerEventTime * 1000;
    const width = el.offsetWidth;
    const before = el.previousElementSibling;
    const tail = before ? before.getBoundingClientRect().right - lane.getBoundingClientRect().left + GAP : 0;
    const from = Math.max(lane.clientWidth - width, tail);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const drift = el.animate(
      still ? [{ opacity: 1 }, { opacity: 1 }] : [{ transform: `translateX(${from}px)` }, { transform: `translateX(${-width}px)` }],
      { duration: still ? time : (time * (from + width)) / Math.max(1, lane.clientWidth), fill: "both" },
    );
    drift.onfinish = () => onDone(event.id);
    if (!still) pace(lane);
    if (lane.matches(":hover")) drift.pause();
    return () => drift.cancel();
  }, [event, onDone]);
  return <span ref={ref} className="event-item" data-kind={event.a.kind}><Told event={event} /></span>;
}

function Told({ event: e }: { event: StreamEvent }) {
  return (
    <>
      <Icon name={ACTIVITY_ICON[e.a.kind]} size={14} />
      {isCount(e) ? <b>{countText(e)}</b> : <><b>{e.a.user ?? someone}</b> <span>{activityText(e.a)}</span></>}
    </>
  );
}

export function EventStrip() {
  const [room] = useRooms();
  const entries = useStore(room.events, (s) => s.entries);
  const bar = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const staff = useFollowerCount(room);
  const [afloat, setAfloat] = useState<StreamEvent[]>([]);
  const lane = useRef<HTMLSpanElement>(null);
  const slug = useStore(room.chat, (s) => s.target?.slug);
  useEffect(() => {
    setAfloat([]);
    return room.onEvent((e) => setAfloat((list) => list.length < MAX_AFLOAT ? [...list, e] : list));
  }, [room, slug]);
  const sunk = useCallback((id: string) => setAfloat((list) => list.filter((e) => e.id !== id)), []);
  useLayoutEffect(() => {
    if (lane.current) pace(lane.current);
  }, [afloat]);
  const hold = (paused: boolean) => lane.current?.getAnimations({ subtree: true }).forEach((a) => paused ? a.pause() : a.play());
  const last = entries[0];
  return (
    <>
      <button ref={bar} type="button" className="event-strip" aria-haspopup="dialog" aria-expanded={open}
        aria-label={`${title} · ${entries.length}`} onClick={() => setOpen(!open)}
        onPointerEnter={() => hold(true)} onPointerLeave={() => hold(false)}>
        <Icon name="bell" size={16} />
        <span className="event-peek">
          <span ref={lane} className="event-lane">{afloat.map((e) => <Floating key={e.id} event={e} onDone={sunk} />)}</span>
          {!afloat.length && (last ? (
            <span className="event-last" data-kind={last.a.kind}>{t("Latest", "Son")} <Told event={last} /><time className="tnum">{hm.format(last.at)}</time></span>
          ) : (
            <span className="event-none">{t("New follows, subs, gifts, KICKs and raids appear here", "Yeni takip, abonelik, hediye, KICKs ve baskınlar burada görünür")}</span>
          ))}
        </span>
        <Icon name="chevronDown" size={13} />
      </button>
      {open && bar.current && (
        <Popover anchor={bar.current} onClose={close} side="bottom" className="event-pop" label={title}>
          <EventList entries={entries} slug={slug ?? ""} staff={staff} />
        </Popover>
      )}
    </>
  );
}

const EventRow = memo(function EventRow({ event, slug }: { event: StreamEvent; slug: string }) {
  const { a, at } = event;
  const more = (a.amount ?? 0) - a.names.length;
  return (
    <li data-kind={a.kind}>
      <Icon name={ACTIVITY_ICON[a.kind]} size={17} />
      <div>
        {isCount(event) ? <b>{countText(event)}</b> : <>
          {a.user ? <button type="button" onClick={(e) => openUser(e.currentTarget, a.user!, slug)}>{a.user}</button> : <b>{someone}</b>}
          {" "}{activityText(a)}
        </>}
        {a.kind === "gift" && (a.amount ?? 0) > 1 && a.names.length > 0 && (
          <p>{a.names.join(", ")}{more > 0 && t(` and ${fmtInt(more)} more`, ` ve ${fmtInt(more)} kişi daha`)}</p>
        )}
        {a.text && <p dir="auto">{withoutEmoteCodes(a.text)}</p>}
      </div>
      <time className="tnum" dateTime={new Date(at).toISOString()}>{hms.format(at)}</time>
    </li>
  );
});

function EventList({ entries, slug, staff }: { entries: readonly StreamEvent[]; slug: string; staff: boolean }) {
  const [filter, setFilter] = useState(0);
  const me = useMe();
  const seconds = usePref("streamerEventTime");
  const { kinds } = FILTERS[filter];
  const rows = kinds ? entries.filter((e) => kinds.includes(e.a.kind)) : entries;
  return (
    <div className="event-panel">
      <div className="event-filters" role="group" aria-label={title}>
        {FILTERS.map((f, i) => (
          <button type="button" key={f.label} aria-pressed={i === filter} onClick={() => setFilter(i)}>{f.label}</button>
        ))}
      </div>
      {rows.length ? <ol>{rows.map((e) => <EventRow key={e.id} event={e} slug={slug} />)}</ol> : (
        <EmptyState icon="bell" title={t("Nothing here yet", "Henüz bir şey yok")}
          body={t("Events are listed from the moment you open this chat.", "Etkinlikler bu sohbeti açtığın andan itibaren listelenir.")} />
      )}
      <footer>
        {!staff && (
          <p>{t("Kick shows who followed only to the channel’s owner and moderators.", "Kick, kimin takip ettiğini yalnızca kanal sahibine ve moderatörlere gösterir.")}
            {!me && <button type="button" className="link" onClick={() => void signIn()}>{t("Sign in", "Giriş yap")}</button>}</p>
        )}
        <div>
          <span>{t("Time in the strip", "Şeritte kalma süresi")}</span>
          <Segmented label={t("Time in the strip", "Şeritte kalma süresi")} value={seconds}
            options={[10, 20, 40].map((n) => [n, t(`${n}s`, `${n} sn`)] as const)} onChange={(streamerEventTime) => prefs.set({ streamerEventTime })} />
        </div>
      </footer>
    </div>
  );
}

export function EventsPanel({ room, slug }: { room: Room; slug: string }) {
  const entries = useStore(room.events, (s) => s.entries);
  return <EventList entries={entries} slug={slug} staff={useStaff(room)} />;
}
