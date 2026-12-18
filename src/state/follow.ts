import { api, toApiError } from "../api/commands";
import { kickUrl, openExternal } from "./actions";
import type { Channel } from "../api/types";
import { fetchQuery, invalidate, updateQueryData } from "../lib/query";
import { auth, handleSessionError, signIn } from "./auth";
import { toast } from "./toasts";

const busy = new Set<string>();

function completeOnKick(slug: string, name: string, wanted: boolean) {
  const user = auth.get().me;
  if (!user) return;
  const check = async () => {
    window.clearTimeout(expiry);
    if (auth.get().me?.id !== user.id) return;
    try {
      const channel = await fetchQuery(`channel:${slug}`, () => api.channelGet(slug));
      if (auth.get().me?.id !== user.id) return;
      if (channel.following === wanted) {
        invalidate(`followed:${user.id}`);
        toast(wanted ? `${name} takip ediliyor` : `${name} takipten çıkarıldı`);
      } else {
        toast(`Takip değişikliği doğrulanamadı. Kick’te ${user.username} hesabını kullan.`, { label: "Kontrol et", run: check });
      }
    } catch (e) {
      handleSessionError(e, "Takip durumu alınamadı");
    }
  };
  const expiry = window.setTimeout(() => window.removeEventListener("focus", check), 600_000);
  window.addEventListener("focus", check, { once: true });
  openExternal(kickUrl(encodeURIComponent(slug)));
}

export async function toggleFollow(slug: string, name: string, following: boolean) {
  if (!auth.get().me) {
    if (!(await signIn())) return;
  }
  if (busy.has(slug)) return;
  busy.add(slug);
  const next = !following;
  const key = `channel:${slug}`;
  const userId = auth.get().me?.id;
  try {
    await api.followSet(slug, next);
    if (auth.get().me?.id !== userId) return;
    updateQueryData<Channel>(key, (c) => ({
      ...c,
      following: next,
      followers: Math.max(0, c.followers + (c.following === next ? 0 : next ? 1 : -1)),
    }));
    toast(next ? `${name} takip ediliyor` : `${name} takipten çıkarıldı`);
    invalidate("followed");
  } catch (e) {
    if (auth.get().me?.id !== userId) return;
    const { kind } = toApiError(e);
    if (kind === "rateLimited" || kind === "blocked") {
      toast(
        `Kick ${next ? "takip isteğini" : "takipten çıkmayı"} sınırladı. İşlemi tarayıcıda tamamla.`,
        { label: "Kick’te aç", run: () => completeOnKick(slug, name, next) },
        15_000,
      );
      return;
    }
    handleSessionError(e, next ? "Takip edilemedi" : "Takipten çıkılamadı");
  } finally {
    busy.delete(slug);
  }
}
