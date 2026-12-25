import { openStreamer } from "../state/view";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { fmtVolume } from "../shell/playbackFormat";
import { Slider } from "../shell/Slider";
import { XpFlash, XpMeter, xpTip } from "../shell/XpMeter";
import { useAwake } from "../shell/VideoControls";
import { useMe } from "../state/auth";
import type { ChannelRef } from "../state/library";
import { usePresence } from "../state/presence";
import { useXpSession } from "../state/xpSession";
import { navigate } from "../state/router";
import { Avatar, Button, IconButton, Img } from "../ui/common";
import { Segmented } from "../ui/form";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { arrange, type Rect } from "./arrange";
import { earnerOf } from "./earner";
import { Picker, PickList } from "./Picker";
import { engineOf, enterMulti, MAX_TILES, removeFromMulti, setLayout, setMain, setMultiFull, setXp, useMulti } from "./state";

const GAP = 8;

function Status({ slug, name }: { slug: string; name: string }) {
  const phase = useMulti((s) => s.tiles[slug]?.phase);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (phase !== "waiting" && phase !== "loading") return;
    const id = window.setTimeout(() => setSlow(true), 1500);
    return () => window.clearTimeout(id);
  }, [phase]);
  if (phase === "offline")
    return (
      <div className="mt-state">
        <strong>{t(`${name} is offline`, `${name} şu an çevrimdışı`)}</strong>
        <span>{t("Starts by itself when the stream begins.", "Yayın başlayınca kendiliğinden açılır.")}</span>
      </div>
    );
  if (phase === "error")
    return (
      <div className="mt-state">
        <strong>{t("Can’t connect to the stream", "Yayına ulaşılamıyor")}</strong>
        <Button icon="refresh" onClick={(e) => (e.stopPropagation(), engineOf(slug)?.retry())}>
          {t("Try again", "Tekrar dene")}
        </Button>
      </div>
    );
  if (!slow) return null;
  return <div className="surface-buffering">{phase === "loading" ? t("Loading", "Yükleniyor") : t("Buffering", "Arabelleğe alınıyor")}</div>;
}

/** Which stream earns XP, and the choice of it. */
function XpChoice() {
  const list = useMulti((s) => s.list);
  const tiles = useMulti((s) => s.tiles);
  const xp = useMulti((s) => s.xp);
  const earner = useMulti(earnerOf);
  const active = usePresence();
  const { total } = useXpSession();
  const name = (slug: string | null) => tiles[slug ?? ""]?.channel?.name ?? list.find((c) => c.slug === slug)?.name;
  const on = active && !!earner;
  const avatar = tiles[earner ?? ""]?.channel?.avatar ?? list.find((c) => c.slug === earner)?.avatar ?? null;
  const standIn = !!xp && !!earner && earner !== xp;
  const tip = !earner
    ? t("No stream is playing to earn XP from", "XP kazanılacak, oynayan yayın yok")
    : !active
      ? t("Connecting to Kick for XP", "XP için Kick'e bağlanılıyor")
      : standIn
        ? t(`${name(xp)} is offline. Reports switch back when it returns.`, `${name(xp)} yayında değil. Yayın başlayınca tekrar Kick’e bildirilir.`)
        : xpTip(total);
  const choose = (el: HTMLElement) =>
    openMenu(
      el,
      [
        { label: t("Automatic (the one with the sound)", "Otomatik (sesi açık olan)"), checked: !xp, onSelect: () => setXp(null) },
        ...list.map((c) => ({ label: name(c.slug) ?? c.name, checked: xp === c.slug, onSelect: () => setXp(c.slug) })),
      ],
      { align: "end", side: "bottom" },
    );
  return (
    <button type="button" className="xp-pick" data-on={on ? "" : undefined} data-tip={tip} data-tip-side="bottom" aria-haspopup="menu" onClick={(e) => choose(e.currentTarget)}>
      <XpMeter on={on} />
      {earner && <Avatar src={avatar} name={name(earner) ?? earner} size={20} />}
      <span className="xp-name">{earner ? name(earner) : t("Nobody is live", "Yayın yok")}</span>
      <Icon name="chevronDown" size={13} />
      <XpFlash on={on} />
    </button>
  );
}

function Tile({ channel, rect, main, alone }: { channel: ChannelRef; rect: Rect; main: boolean; alone: boolean }) {
  const { slug } = channel;
  const tile = useMulti((s) => s.tiles[slug]);
  const me = useMe();
  const chosen = useMulti((s) => s.xp === slug);
  const earns = useMulti((s) => earnerOf(s) === slug);
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const awake = useAwake(root);
  const engine = engineOf(slug);

  useLayoutEffect(() => {
    if (engine && host.current && engine.video.parentElement !== host.current) host.current.appendChild(engine.video);
  }, [engine]);
  useEffect(() => engine?.resize(rect.h * devicePixelRatio), [engine, rect.h]);

  const name = tile?.channel?.name ?? channel.name;
  const live = tile?.channel?.live;
  const silent = !tile || tile.muted || tile.volume === 0;
  const small = rect.w < 340;
  const tiny = rect.w < 220;
  const off = tile?.phase === "offline" || tile?.phase === "error";
  const pickQuality = (el: HTMLElement) =>
    openMenu(
      el,
      [
        { label: t("Automatic (fits the size)", "Otomatik (boyuta göre)"), checked: !tile?.quality, onSelect: () => engine?.setQuality(0) },
        ...(tile?.heights ?? []).map((h) => ({ label: `${h}p`, checked: tile?.quality === h, onSelect: () => engine?.setQuality(h) })),
      ],
      { align: "end", side: "top" },
    );
  return (
    <div
      ref={root}
      className="mt"
      role="group"
      aria-label={name}
      data-main={main && !alone ? "" : undefined}
      data-awake={awake ? "" : undefined}
      data-small={small ? "" : undefined}
      style={{ transform: `translate(${rect.x}px, ${rect.y}px)`, width: rect.w, height: rect.h }}
      onClick={() => setMain(slug)}
      onDoubleClick={() => setLayout("focus")}
    >
      {live?.thumbnail && tile?.phase === "loading" && <Img src={live.thumbnail} className="mt-poster" />}
      <div ref={host} className="mt-video" data-off={off ? "" : undefined} />
      <Status slug={slug} name={name} />
      <div className="mt-top">
        <Avatar src={tile?.channel?.avatar ?? channel.avatar} name={name} size={small ? 20 : 26} />
        <button type="button" className="mt-name" data-tip={t("Go to channel", "Kanala git")} onClick={(e) => (e.stopPropagation(), openStreamer(slug))}><strong>{name}</strong></button>
        {main && !alone && !small && (
          <span className="mt-tag">
            <Icon name="chat" size={12} />
            {t("Sound and chat", "Ses ve sohbet")}
          </span>
        )}
      </div>
      <div className="mt-bar" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        {!off && (
          <IconButton
            variant="glyph"
            icon={silent ? "volumeOff" : "volume"}
            tip={silent ? t("Unmute", "Sesi aç") : t("Mute", "Sessiz")}
            onClick={() => engine?.sound(silent ? { muted: false, volume: tile?.volume || 0.5 } : { muted: true })}
          />
        )}
        {!off && !small && (
          <Slider
            label={t("Volume", "Ses")}
            className="slider-volume"
            value={silent ? 0 : tile.volume}
            format={fmtVolume}
            onInput={(volume) => engine?.sound({ volume, muted: volume === 0 })}
          />
        )}
        {live && !small && (
          <span className="mt-viewers tnum">
            <Icon name="users" size={13} />
            {fmtInt(live.viewers)}
          </span>
        )}
        <span className="mt-fill" />
        {me && !alone && (
          <button
            type="button"
            className="mt-xp"
            aria-pressed={chosen}
            data-on={earns ? "" : undefined}
            data-tip={chosen ? t("XP stays with this stream. Click to follow the sound again", "XP bu yayına sabit. Sesi izlesin diye tıkla") : t("Earn XP from this stream", "XP'yi bu yayından kazan")}
            onClick={() => setXp(chosen ? null : slug)}
          >
            {chosen && <Icon name="pin" size={12} />}
            XP
          </button>
        )}
        {!tiny && !!tile?.heights.length && <IconButton variant="glyph" icon="quality" tip={t("Quality", "Kalite")} onClick={(e) => pickQuality(e.currentTarget)} />}
        {!tiny && <IconButton variant="glyph" icon="external" tip={t("Channel page", "Kanal sayfası")} onClick={() => navigate({ name: "channel", slug })} />}
        <IconButton variant="glyph" icon="x" tip={t("Remove", "Çıkar")} onClick={() => removeFromMulti(slug)} />
      </div>
    </div>
  );
}

export function MultiPage() {
  const list = useMulti((s) => s.list);
  const main = useMulti((s) => s.main);
  const layout = useMulti((s) => s.layout);
  const full = useMulti((s) => s.full);
  const me = useMe();
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  useEffect(enterMulti, []);
  useLayoutEffect(() => {
    const el = stage.current!;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rects = arrange(list.length, box.w, box.h, GAP, layout, Math.max(0, list.findIndex((c) => c.slug === main)));
  return (
    <div className="multi" data-full={full ? "" : undefined}>
      <header className="multi-head">
        <h1>{t("Multi-view", "Çoklu izleme")}</h1>
        <span className="multi-count tnum">{list.length} / {MAX_TILES}</span>
        <span className="mt-fill" />
        {me && list.length > 1 && <XpChoice />}
        {list.length > 1 && (
          <Segmented
            label={t("Layout", "Yerleşim")}
            value={layout}
            options={[["grid", t("Grid", "Izgara")], ["focus", t("One large", "Biri büyük")]]}
            onChange={setLayout}
          />
        )}
        {list.length > 0 && (
          <>
            <Button icon="plus" aria-label={t("Add a stream", "Yayın ekle")} aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
              <span className="mh-text">{t("Add a stream", "Yayın ekle")}</span>
            </Button>
            <IconButton icon="fullscreen" tip={t("Full screen", "Tam ekran")} tipKey="F" onClick={() => void setMultiFull(true)} />
          </>
        )}
      </header>
      <div ref={stage} className="multi-stage" data-empty={list.length ? undefined : ""}>
        {rects.length > 0 && list.map((c, i) => <Tile key={c.slug} channel={c} rect={rects[i]} main={c.slug === main} alone={list.length === 1} />)}
      </div>
      {!list.length && (
        <div className="multi-empty">
          <h2>{t("Watch several streams at once", "Birkaç yayını aynı anda izle")}</h2>
          <p>
            {t(
              `Pick up to ${MAX_TILES}. Click a picture to hear it and open its chat.`,
              `En çok ${MAX_TILES} yayın seç. Görüntüye tıklayınca sesi ve sohbeti açılır.`,
            )}
          </p>
          <PickList />
        </div>
      )}
      {anchor && list.length > 0 && <Picker anchor={anchor} onClose={() => setAnchor(null)} />}
    </div>
  );
}
