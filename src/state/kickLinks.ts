import { api, toApiError } from "../api/commands";
import { on } from "../api/events";
import type { Clip } from "../api/types";
import { t } from "../lib/i18n";
import { parseHandoff, parseKickLink, type KickTarget } from "../lib/kickLink";
import { multi, setMultiFull } from "../multi/state";
import type { MenuItem } from "../ui/Menu";
import { copyText, openExternal } from "./actions";
import { playClip, player, playVod, setFullscreen, setTheater, withChannel } from "./player";
import { prefs } from "./prefs";
import { navigate, restored } from "./router";
import { openInTab } from "./tabs";
import { ERROR_COPY, toast } from "./toasts";
import { exitStreamer, inStreamer } from "./view";

/** Paste it as a bookmark's address: on a Kick page it pauses the video there and opens the page here. */
export const BOOKMARK = 'javascript:void(document.querySelectorAll("video").forEach(v=>v.pause()),location.href="kickflex:"+location.href)';

export function openClip(clip: Clip) {
  void withChannel(clip.channelSlug, (ch) => {
    void playClip(ch, clip);
    navigate({ name: "channel", slug: ch.slug });
  });
}

let asked = 0;

/** Shows what a Kick address leads to, out of any view that would cover it. */
export function openKick(target: KickTarget) {
  const turn = ++asked;
  exitStreamer();
  if (multi.get().full) void setMultiFull(false);
  if (player.get().fullscreen) void setFullscreen(false);
  setTheater(false);
  if (target.kind === "page") {
    navigate(target.route);
    return;
  }
  const failed = (e: unknown) => {
    if (turn !== asked) return;
    const { kind } = toApiError(e);
    toast(kind !== "notFound" ? ERROR_COPY[kind].title
      : target.kind === "clip" ? t("Kick no longer has this clip", "Kick'te bu klip artık yok")
      : t("Kick doesn't list this broadcast anymore", "Kick bu yayını artık listelemiyor"),
      { label: t("Open in browser", "Tarayıcıda aç"), run: () => openExternal(target.url) }, 8000);
  };
  if (target.kind === "clip") {
    void api.clipGet(target.id).then((clip) => { if (turn === asked) openClip(clip); }, failed);
    return;
  }
  void api.vodGet(target.slug, target.id).then((vod) => {
    if (turn !== asked) return;
    void withChannel(target.slug, (ch) => {
      void playVod(ch, vod, target.at ?? undefined);
      navigate({ name: "channel", slug: ch.slug });
    });
  }, failed);
}

/** The Kick target of a link that opens here. Streamer mode keeps its desk, so links leave it for the browser. */
export const opensHere = (url: string) => (prefs.get().kickLinksHere && !inStreamer() ? parseKickLink(url) : null);

/** A link someone wrote: Kick's open here, the rest in the browser. */
export function openLink(url: string, onOpened?: () => void) {
  const target = opensHere(url);
  if (!target) return openExternal(url, onOpened);
  openKick(target);
  onOpened?.();
}

export function openLinkAside(url: string) {
  const target = opensHere(url);
  if (target?.kind === "page") openInTab(target.route, false);
  else openLink(url);
}

export function linkMenu(url: string, open: () => void): MenuItem[] {
  const target = parseKickLink(url);
  return [
    ...(target ? [{ label: t("Open in KickFlex", "KickFlex'te aç"), icon: "play" as const, onSelect: () => openKick(target) }] : []),
    ...(target?.kind === "page" ? [{ label: t("Open in a new tab", "Yeni sekmede aç"), icon: "plus" as const, onSelect: () => openInTab(target.route, false) }] : []),
    { label: t("Open in browser", "Tarayıcıda aç"), icon: "external", onSelect: () => (target ? openExternal(target.url) : open()) },
    { label: t("Copy link", "Bağlantıyı kopyala"), icon: "link", onSelect: () => void copyText(target?.url ?? url) },
  ];
}

/** Addresses that arrive from the browser, at start or while KickFlex runs. */
export function initKickLinks(): () => void {
  const take = async (use: boolean) => {
    const text = await api.linkTake().catch(() => null);
    if (!text || !use) return;
    const target = parseHandoff(text);
    if (target) openKick(target);
    else toast(t("KickFlex can't open this Kick page", "KickFlex bu Kick sayfasını açamıyor"));
  };
  // A restart for an update repeats the first start's address; its tabs are back already.
  void take(!restored);
  return on("link:open", () => void take(true));
}
