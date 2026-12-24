import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/commands";
import type { Challenge, Prize } from "../api/types";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import "../styles/chest.css";
import { prizeLabel, rarity } from "../pages/Rewards";
import { matchInventory, nextReveal, noteReady, openReadyChests, reveals, syncResults } from "../state/chests";
import { chestKey, type ChestResult } from "../state/chestHistory";
import { chestName, useRewards } from "../state/rewards";
import { Icon } from "../ui/Icon";
import { usePref } from "../state/prefs";
import { navigate, useRoute } from "../state/router";
import { toast } from "../state/toasts";
import { IconButton, Img } from "../ui/common";
import { OpenChest } from "./OpenChest";

const UNBOX = "https://static.kick.com/rewards/daily-rewards/unbox.webm";
const CELL = 92;
const RETRY_FIRST = 10_000;
const RETRY_LONGEST = 120_000;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where a prize goes: emotes to the chat's emote button, the rest to Rewards. */
function homeOf(p: Prize): Element | null {
  const shown = (s: string) => {
    const el = document.querySelector(s);
    return el && el.getBoundingClientRect().width > 0 ? el : null;
  };
  const emote = /\/emotes?\//.test(p.thumbnail ?? "");
  return (emote ? shown("[data-prize-home=emote]") : null) ?? shown("[data-prize-home=rewards] .icon");
}

/** The prize leaves the card, arcs over to its place and lands there. */
async function fly(from: HTMLElement, p: Prize, signal: AbortSignal) {
  const home = homeOf(p);
  const src = p.thumbnail ?? p.card;
  if (!home || !src || calm()) return;
  const a = from.getBoundingClientRect();
  const b = home.getBoundingClientRect();
  const dx = b.x + b.width / 2 - (a.x + a.width / 2);
  const dy = b.y + b.height / 2 - (a.y + a.height / 2);
  // Two nested boxes, one per axis, give a curve without computing a path.
  const slide = document.createElement("div");
  slide.className = "chest-fly";
  slide.style.cssText = `left:${a.x}px;top:${a.y}px;width:${a.width}px;height:${a.height}px`;
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  slide.append(img);
  document.body.append(slide);
  signal.addEventListener("abort", () => slide.remove(), { once: true });
  from.style.visibility = "hidden";
  const time = { duration: 900, fill: "forwards" as const };
  try {
    slide.animate([{ transform: "none" }, { transform: `translateX(${dx}px)` }], { ...time, easing: "cubic-bezier(0.5, 0, 0.7, 0.6)" });
    await img.animate(
      [
        { transform: "none", easing: "cubic-bezier(0.2, 0.6, 0.4, 1)" },
        { transform: "translateY(-34px) scale(1.15) rotate(-8deg)", offset: 0.25, easing: "cubic-bezier(0.6, 0, 0.8, 0.5)" },
        { transform: `translateY(${dy}px) scale(${Math.min(1, 22 / a.width)}) rotate(0deg)` },
      ],
      time,
    ).finished;
  } finally {
    slide.remove();
  }
  if (signal.aborted) return;
  home.animate([{ transform: "none" }, { transform: "scale(1.45)", offset: 0.3 }, { transform: "scale(0.92)", offset: 0.65 }, { transform: "none" }], {
    duration: 460,
    easing: "ease-out",
  });
}

function Card({ result, roulette, onDone }: { result: ChestResult; roulette: Prize[]; onDone: () => void }) {
  const { winner } = result;
  const [stage, setStage] = useState<"unbox" | "spin" | "won" | "leave">(calm() || !winner ? "won" : "unbox");
  const reel = useRef<HTMLDivElement>(null);
  const prize = useRef<HTMLDivElement>(null);
  const [items] = useState(() => {
    if (!winner || calm() || !(winner.thumbnail || winner.card)) return [];
    const others = roulette.filter((p) => p.id !== winner.id && (p.thumbnail || p.card));
    return others.length ? [...Array.from({ length: 14 }, (_, i) => others[i % others.length]), winner] : [];
  });

  useEffect(() => {
    let alive = true;
    const after = (ms: number, next: () => void) => {
      const id = window.setTimeout(next, ms);
      return () => window.clearTimeout(id);
    };
    // The clip normally ends first; this covers one that never loads.
    if (stage === "unbox") return after(5000, () => setStage("spin"));
    if (stage === "spin") {
      if (items.length < 2) return setStage("won");
      const run = reel.current!.animate(
        [{ transform: "none" }, { transform: `translateY(-${(items.length - 1) * CELL}px)` }],
        { duration: 2200, easing: "cubic-bezier(0.12, 0.75, 0.15, 1)", fill: "forwards" },
      );
      run.finished.then(() => alive && setStage("won"), () => {});
      return () => {
        alive = false;
        run.cancel();
      };
    }
    if (stage === "won") return after(6000, () => setStage("leave"));
    if (!winner) return after(260, onDone);
    const controller = new AbortController();
    void fly(prize.current!, winner, controller.signal).catch(() => {}).then(() => alive && onDone());
    return () => {
      alive = false;
      controller.abort();
    };
  }, [stage, items, winner, onDone]);

  return (
    <button type="button" className="chest-drop" data-stage={stage === "won" && !winner ? "unknown" : stage} data-rarity={winner?.rarity ?? undefined}
      onClick={() => {
        if (stage === "leave") return;
        if (stage !== "won") return setStage("won");
        setStage("leave");
        navigate({ name: "rewards" });
        reveals.set({ focusHistory: true });
      }}>
      <div className="chest-window">
        {stage === "unbox" ? (
          <video src={UNBOX} autoPlay muted playsInline onEnded={() => setStage("spin")} onError={() => setStage("spin")} />
        ) : stage === "spin" ? (
          <div ref={reel}>
            {items.map((p, i) => (
              <span key={i} className="chest-cell" data-rarity={p.rarity}><Img src={p.thumbnail ?? p.card} /></span>
            ))}
          </div>
        ) : (
          <div ref={prize} className="chest-cell chest-prize">
            <Img src={winner?.thumbnail ?? winner?.card ?? null} fallback={<Icon name={winner ? "gift" : "clock"} size={36} />} />
          </div>
        )}
      </div>
      <div className="chest-text" role="status">
        <small>{result.chest || t("Reward chest", "Ödül sandığı")}</small>
        {stage === "unbox" || stage === "spin" ? (
          <strong>{t("Opening your chest", "Sandığın açılıyor")}</strong>
        ) : (
          <>
            <strong>{winner ? prizeLabel(winner) : t("Kick hasn’t reported the prize", "Kick ödülü bildirmedi")}</strong>
            {winner && <span className="chest-rarity">{[t("You won", "Kazandın"), rarity(winner.rarity)].filter(Boolean).join(" · ")}</span>}
            <small>{t("View chest history", "Sandık geçmişine bak")} →</small>
          </>
        )}
      </div>
    </button>
  );
}

const ASK_MS = 15_000;

/** A full chest that waits for its owner. It leaves after a while; the button under the player, the level panel and Rewards keep offering it. */
function Ask({ chest, name, viewer, onLater }: { chest: Challenge; name: string; viewer: number; onLater: () => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const id = window.setTimeout(onLater, ASK_MS);
    return () => window.clearTimeout(id);
  }, [held, onLater]);
  return (
    <section className="chest-drop chest-ask" aria-label={name} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <div className="chest-window">
        {chest.animation && !calm() ? <video src={chest.animation} autoPlay loop muted playsInline aria-hidden="true" /> : <span className="chest-cell"><Icon name="gift" size={36} /></span>}
      </div>
      <div className="chest-text">
        <strong role="status">{t(`${name} is full`, `${name} doldu`)}</strong>
        <small>{t(`${chest.threshold} minutes watched`, `${chest.threshold} dakika izledin`)}</small>
        <OpenChest chest={chest} viewer={viewer} label={t("Open chest", "Sandığı aç")} />
      </div>
      <IconButton variant="glyph" icon="x" tip={t("Later", "Sonra")} onClick={onLater} />
    </section>
  );
}

/** Watches the chests, opens finished ones by itself and shows each prize in the top right corner. */
export function ChestDrop() {
  const { me, challenges, drops, readyDrops, ready, history } = useRewards();
  const auto = usePref("autoChests");
  const list = challenges.data;
  const id = me?.id;
  const entry = useStore(reveals, (s) => s.id === id ? s.queue[0] : undefined);
  const landed = useCallback(() => { if (entry) nextReveal(entry); }, [entry]);
  const needsNames = history.some(({ winner }) => winner && !winner.name);
  const inventory = useQuery(id && needsNames ? `inventory:${id}` : null, api.inventory, 5 * 60_000);
  const [visible, setVisible] = useState(!document.hidden);

  useEffect(() => {
    const on = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  useEffect(() => {
    if (id && list) syncResults(id, list);
  }, [id, list]);
  useEffect(() => {
    if (id && inventory.data) matchInventory(id, inventory.data);
  }, [id, history, inventory.data]);

  // While watching, the list is read after every report (xpSession), so a chest opens as it fills.
  const recheck = challenges.reload;
  const recheckDrops = drops.reload;
  useEffect(() => {
    if (!id) return;
    const timer = window.setInterval(recheck, 5 * 60_000);
    const slow = window.setInterval(recheckDrops, 5 * 60_000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(slow);
    };
  }, [id, recheck, recheckDrops]);

  const notify = () =>
    toast(t("A reward is ready to claim", "Alınmayı bekleyen bir ödül var"), {
      label: t("Open", "Aç"),
      run: () => navigate({ name: "rewards" }),
    });
  useEffect(() => {
    if (!auto || !id || !list) return;
    let timer: number | undefined;
    let alive = true;
    const open = (wait: number) => void openReadyChests(list, id).then((retry) => {
      if (retry && alive) timer = window.setTimeout(open, wait, Math.min(wait * 2, RETRY_LONGEST));
    });
    open(RETRY_FIRST);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [auto, id, list]);

  const announced = useRef(readyDrops);
  useEffect(() => {
    if (readyDrops > announced.current) notify();
    announced.current = readyDrops;
  }, [readyDrops]);

  // A chest KickFlex doesn't open by itself is offered once, and noted for later.
  const stuck = useStore(reveals, (s) => s.stuck);
  const [later, setLater] = useState<ReadonlySet<string>>(new Set());
  const route = useRoute();
  const waiting = ready.filter((c) => !auto || stuck.has(chestKey(c)));
  const waitingKeys = waiting.map(chestKey).join();
  useEffect(() => {
    if (id && list) for (const c of waiting) noteReady(c, id, chestName(c, list));
  }, [id, waitingKeys]);
  const offered = waiting.find((c) => !later.has(chestKey(c)));
  const offeredKey = offered && chestKey(offered);
  const putOff = useCallback(() => {
    if (offeredKey) setLater((s) => new Set([...s, offeredKey]));
  }, [offeredKey]);

  if (!visible) return null;
  if (!entry) return id && offered && route.name !== "rewards"
    ? <Ask key={offeredKey} chest={offered} name={chestName(offered, list!)} viewer={id} onLater={putOff} /> : null;
  const result = history.find((r) => r.key === entry.result.key) ?? entry.result;
  return <Card key={`${id}:${result.key}`} result={result} roulette={entry.roulette} onDone={landed} />;
}
