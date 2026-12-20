import { api, toApiError } from "../api/commands";
import type { Channel } from "../api/types";
import { t } from "../lib/i18n";
import { fetchQuery, invalidate, updateQueryData } from "../lib/query";
import { auth, handleSessionError, signIn } from "./auth";
import { toast } from "./toasts";

const busy = new Set<string>();

function showFollowStatus(name: string, following: boolean) {
  toast(following ? t(`Following ${name}`, `${name} takip ediliyor`) : t(`Unfollowed ${name}`, `${name} takipten çıkarıldı`));
}

async function confirmInApp(slug: string, name: string, wanted: boolean) {
  const user = auth.get().me;
  if (!user) return;
  const check = async () => {
    if (auth.get().me?.id !== user.id) return;
    const channel = await fetchQuery(`channel:${slug}`, () => api.channelGet(slug));
    if (auth.get().me?.id !== user.id) return;
    if (channel.following === wanted) {
      invalidate(`followed:${user.id}`);
      invalidate(`standing:${slug}:`);
      showFollowStatus(name, wanted);
    } else {
      toast(t("Couldn’t confirm the change to your follows.", "Takip değişikliği doğrulanamadı."), {
        label: t("Check again", "Kontrol et"),
        run: () => void check().catch((e) => handleSessionError(e, t("Couldn’t check follow status", "Takip durumu alınamadı"))),
      });
    }
  };
  try {
    toast(wanted ? t(`Following ${name} on Kick…`, `${name} Kick üzerinden takip ediliyor…`) : t(`Unfollowing ${name} on Kick…`, `${name} Kick üzerinden takipten çıkarılıyor…`));
    await api.followConfirm(slug, wanted);
    await check();
  } catch (e) {
    handleSessionError(e, t("Couldn’t update follow status", "Takip işlemi tamamlanamadı"));
  }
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
    showFollowStatus(name, next);
    invalidate("followed");
    invalidate(`standing:${slug}:`);
  } catch (e) {
    if (auth.get().me?.id !== userId) return;
    const { kind } = toApiError(e);
    if (kind === "rateLimited" || kind === "blocked") {
      await confirmInApp(slug, name, next);
      return;
    }
    handleSessionError(e, next ? t("Couldn’t follow channel", "Takip edilemedi") : t("Couldn’t unfollow channel", "Takipten çıkılamadı"));
  } finally {
    busy.delete(slug);
  }
}
