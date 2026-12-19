import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { api } from "../api/commands";
import { on } from "../api/events";
import type { GrabTarget, GrabUpdate } from "../api/types";
import { t } from "../lib/i18n";
import { createStore, useStore } from "../lib/store";
import { player, video, type Source } from "./player";
import { toast, toastError } from "./toasts";

export type Grab = Omit<GrabUpdate, "state"> & {
  kind: GrabTarget["kind"];
  slug: string;
  title: string;
  state: "running" | "paused" | "done" | "failed";
};

export const grabs = createStore({ list: [] as Grab[] });
let nextId = Date.now() % 1_000_000;

const patch = (id: number, p: Partial<Grab>) =>
  grabs.set((s) => ({ list: s.list.map((g) => (g.id === id ? { ...g, ...p } : g)) }));

export const reveal = (path: string) =>
  void revealItemInDir(path).catch(() => toast(t("Couldn’t open folder", "Klasör açılamadı")));

export function initGrabs(): () => void {
  return on("grab:update", (u) => {
    const g = grabs.get().list.find((x) => x.id === u.id);
    if (!g) return;
    const paused = g.state === "paused" && u.state === "running";
    patch(u.id, { ...u, path: u.path ?? g.path, state: paused ? "paused" : u.state });
    if (u.state === "done" && u.path) {
      const path = u.path;
      toast(
        g.kind === "live" ? t("Recording saved", "Kayıt kaydedildi") : t("Download complete", "İndirme tamamlandı"),
        { label: t("Show", "Göster"), run: () => reveal(path) },
        8000,
      );
    } else if (u.state === "failed") {
      toast(g.kind === "live" ? t("Couldn’t record stream", "Yayın kaydedilemedi") : t("Download failed", "İndirilemedi"));
    }
  });
}

const pad = (n: number) => String(n).padStart(2, "0");
const stamp = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}`;

async function start(target: GrabTarget, slug: string, name: string, title: string, when: string) {
  const id = ++nextId;
  const item: Grab = { id, kind: target.kind, slug, title, state: "running", bytes: 0, seconds: 0, total: null, path: null };
  grabs.set((s) => ({ list: [item, ...s.list].slice(0, 30) }));
  try {
    await api.grabStart(id, target, [name, title, when], null);
    toast(target.kind === "live" ? t("Recording stream", "Yayın kaydediliyor") : t("Downloading", "İndiriliyor"));
  } catch (e) {
    patch(id, { state: "failed" });
    toastError(e, t("Couldn’t start", "Başlatılamadı"));
  }
}

export const recordingOf = (list: Grab[], slug: string | undefined) =>
  list.find((g) => g.kind === "live" && g.slug === slug && (g.state === "running" || g.state === "paused"));

export function toggleRecording(source: Source) {
  if (source.kind !== "live") return;
  const running = recordingOf(grabs.get().list, source.channel.slug);
  if (running) stopGrab(running.id);
  else void start({ kind: "live", slug: source.channel.slug }, source.channel.slug, source.channel.name, source.live.title, stamp());
}

/** Saves the VOD or clip; `range` (seconds) saves only that part of a VOD. */
export function download(source: Extract<Source, { kind: "vod" | "clip" }>, range?: [number, number]) {
  const { channel } = source;
  if (source.kind === "vod") {
    const target: GrabTarget = { kind: "vod", channelId: channel.id, id: source.vod.id, ...(range ? { range } : {}) };
    void start(target, channel.slug, channel.name, source.vod.title, stamp(new Date(source.vod.startedAt)));
  } else {
    void start({ kind: "clip", id: source.clip.id }, channel.slug, channel.name, source.clip.title, stamp(new Date(source.clip.createdAt)));
  }
}

export const stopGrab = (id: number) => void api.grabControl(id, "stop").catch((e) => toastError(e));

export function pauseGrab(id: number, paused: boolean) {
  patch(id, { state: paused ? "paused" : "running" });
  void api.grabControl(id, paused ? "pause" : "resume").catch((e) => toastError(e));
}

export function clearFinished() {
  grabs.set((s) => ({ list: s.list.filter((g) => g.state === "running" || g.state === "paused") }));
}

export const useGrabs = () => useStore(grabs, (s) => s.list);

// ---------------------------------------------------------------- screenshots

async function frame(): Promise<Blob | null> {
  if (!player.get().source || !video.videoWidth) return null;
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d")?.drawImage(video, 0, 0);
  return new Promise((done) => canvas.toBlob(done, "image/png"));
}

export async function saveScreenshot() {
  const slug = player.get().source?.channel.slug;
  const png = await frame();
  if (!png || !slug) return;
  try {
    const path = await api.screenshotSave(`${slug} - ${stamp()}.${pad(new Date().getSeconds())}`, await png.arrayBuffer());
    toast(t("Screenshot saved", "Ekran görüntüsü kaydedildi"), { label: t("Show", "Göster"), run: () => reveal(path) });
  } catch (e) {
    toastError(e, t("Couldn’t save screenshot", "Ekran görüntüsü kaydedilemedi"));
  }
}

export async function copyScreenshot() {
  const png = await frame();
  if (!png) return;
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    toast(t("Screenshot copied", "Ekran görüntüsü kopyalandı"));
  } catch {
    toast(t("Couldn’t copy to clipboard", "Panoya kopyalanamadı"));
  }
}
