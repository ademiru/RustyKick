import { useEffect, useRef, useState } from "react";
import type { Prize, Reveal } from "../api/types";
import { t } from "../lib/i18n";
import { invalidate } from "../lib/query";
import { useStore } from "../lib/store";
import "../styles/chest.css";
import { rarity, useRewards } from "../pages/Rewards";
import { nextReveal, openReadyChests, reveals } from "../state/chests";
import { usePref } from "../state/prefs";
import { usePresence } from "../state/presence";
import { navigate } from "../state/router";
import { toast } from "../state/toasts";
import { Img } from "../ui/common";

const UNBOX = "https://static.kick.com/rewards/daily-rewards/unbox.webm";
const CELL = 92;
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
async function fly(from: HTMLElement, p: Prize) {
  const home = homeOf(p);
  if (!home || calm()) return;
  const a = from.getBoundingClientRect();
  const b = home.getBoundingClientRect();
  const dx = b.x + b.width / 2 - (a.x + a.width / 2);
  const dy = b.y + b.height / 2 - (a.y + a.height / 2);
  // Two nested boxes, one per axis, give a curve without computing a path.
  const slide = document.createElement("div");
  slide.className = "chest-fly";
  slide.style.cssText = `left:${a.x}px;top:${a.y}px;width:${a.width}px;height:${a.height}px`;
  const img = document.createElement("img");
  img.src = p.thumbnail ?? p.card ?? "";
  img.alt = "";
  slide.append(img);
  document.body.append(slide);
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
  home.animate([{ transform: "none" }, { transform: "scale(1.45)", offset: 0.3 }, { transform: "scale(0.92)", offset: 0.65 }, { transform: "none" }], {
    duration: 460,
    easing: "ease-out",
  });
}

function Card({ reveal, onDone }: { reveal: Reveal; onDone: () => void }) {
  const winner = reveal.winner!;
  const [stage, setStage] = useState<"unbox" | "spin" | "won" | "leave">(calm() ? "won" : "unbox");
  const reel = useRef<HTMLDivElement>(null);
  const prize = useRef<HTMLDivElement>(null);
  const others = reveal.roulette.filter((p) => p.id !== winner.id);
  // A short run of what could have been, ending on the prize.
  const [items] = useState(() => (others.length ? [...Array.from({ length: 14 }, (_, i) => others[i % others.length]), winner] : [winner]));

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
    if (stage === "won") return after(2800, () => setStage("leave"));
    void fly(prize.current!, winner).catch(() => {}).then(() => alive && onDone());
    return () => {
      alive = false;
    };
  }, [stage, items, winner, onDone]);

  return (
    <button type="button" className="chest-drop" data-stage={stage} data-rarity={winner.rarity}
      aria-label={t("Reward from your chest", "Sandığından çıkan ödül")}
      onClick={() => (stage === "won" ? setStage("leave") : stage !== "leave" && setStage("won"))}>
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
          <div ref={prize} className="chest-cell chest-prize"><Img src={winner.thumbnail ?? winner.card} /></div>
        )}
      </div>
      <div className="chest-text" role="status">
        {stage === "unbox" || stage === "spin" ? (
          <strong>{t("Opening your chest", "Sandığın açılıyor")}</strong>
        ) : (
          <>
            <strong>{t("You won a reward", "Ödül kazandın")}</strong>
            <span className="chest-rarity">{rarity(winner.rarity)}</span>
          </>
        )}
      </div>
    </button>
  );
}

const landed = () => {
  invalidate("emotes:");
  nextReveal();
};

/** Watches the chests, opens finished ones by itself and shows each prize in the top right corner. */
export function ChestDrop() {
  const { me, challenges, drops, claimable } = useRewards();
  const auto = usePref("autoChests");
  const reveal = useStore(reveals, (s) => s.queue[0]);
  const shown = useStore(reveals, (s) => s.shown);
  const list = challenges.data;
  const id = me?.id;
  const [visible, setVisible] = useState(!document.hidden);

  useEffect(() => {
    const on = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  useEffect(() => reveals.set({ queue: [] }), [id]);

  // Look again every five minutes; while watching, right when the closest chest should be full.
  const recheck = challenges.reload;
  const recheckDrops = drops.reload;
  const watching = usePresence();
  const left = Math.min(5, ...(watching && list ? list : []).filter((c) => c.status === "in_progress").map((c) => c.threshold - c.progress));
  useEffect(() => {
    if (!id) return;
    const timer = window.setInterval(recheck, Math.max(1, left) * 60_000 + 5_000);
    const slow = window.setInterval(recheckDrops, 5 * 60_000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(slow);
    };
  }, [id, left, recheck, recheckDrops]);

  const notify = () =>
    toast(t("A reward is ready to claim", "Alınmayı bekleyen bir ödül var"), {
      label: t("Open", "Aç"),
      run: () => navigate({ name: "rewards" }),
    });
  useEffect(() => {
    if (!auto || !id || !list) return;
    void openReadyChests(list, id).then((stuck) => stuck && notify());
  }, [auto, id, list]);

  // What RustyKick does not open by itself is announced once.
  const waiting = claimable - (auto ? (list?.filter((c) => c.status === "claimable").length ?? 0) : 0);
  const announced = useRef(waiting);
  useEffect(() => {
    if (waiting > announced.current) notify();
    announced.current = waiting;
  }, [waiting]);

  if (!reveal?.winner || !visible) return null;
  return <Card key={shown} reveal={reveal} onDone={landed} />;
}
