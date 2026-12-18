import { api } from "../api/commands";
import type { Channel } from "../api/types";
import { invalidate, updateQueryData } from "../lib/query";
import { auth, handleSessionError, signIn } from "./auth";
import { toast } from "./toasts";

const busy = new Set<string>();

/** Follows or unfollows with an optimistic update of the cached channel; asks to sign in first when needed. */
export async function toggleFollow(slug: string, name: string, following: boolean) {
  if (!auth.get().me) {
    if (!(await signIn())) return;
  }
  if (busy.has(slug)) return;
  busy.add(slug);
  const next = !following;
  const key = `channel:${slug}`;
  updateQueryData<Channel>(key, (c) => ({
    ...c,
    following: next,
    followers: Math.max(0, c.followers + (next ? 1 : -1)),
  }));
  try {
    await api.followSet(slug, next);
    toast(next ? `${name} takip ediliyor` : `${name} takipten çıkarıldı`);
    invalidate("followed");
  } catch (e) {
    updateQueryData<Channel>(key, (c) => ({
      ...c,
      following,
      followers: Math.max(0, c.followers + (next ? -1 : 1)),
    }));
    handleSessionError(e, next ? "Takip edilemedi" : "Takipten çıkılamadı");
  } finally {
    busy.delete(slug);
  }
}
