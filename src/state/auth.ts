import { api, toApiError } from "../api/commands";
import { on } from "../api/events";
import type { Me } from "../api/types";
import { t } from "../lib/i18n";
import { forget } from "../lib/storage";
import { createStore, useStore } from "../lib/store";
import { invalidate } from "../lib/query";
import { toast, toastError } from "./toasts";

export const auth = createStore({
  me: null as Me | null,
  /** false until auth_status answered once; session UI waits for it to avoid a signed-out flash. */
  ready: false,
  signingIn: false,
});

function setMe(me: Me | null) {
  const prev = auth.get().me;
  auth.set({ me, ready: true });
  if (prev?.id !== me?.id) {
    invalidate("followed");
    invalidate("emotes:");
    invalidate("channel:");
  }
}

export function initAuth(): () => void {
  api
    .authStatus()
    .then(setMe)
    .catch(() => auth.set({ ready: true }));
  return on("auth:changed", setMe);
}

export async function signIn(): Promise<boolean> {
  if (auth.get().signingIn) return false;
  auth.set({ signingIn: true });
  try {
    const me = await api.authLogin();
    setMe(me);
    toast(t(`Signed in as ${me.username}`, `${me.username} olarak giriş yapıldı`));
    return true;
  } catch (e) {
    // `invalid` means the user closed the login window: that's a choice, not an error.
    if (toApiError(e).kind !== "invalid") toastError(e, t("Couldn’t sign in", "Giriş yapılamadı"));
    return false;
  } finally {
    auth.set({ signingIn: false });
  }
}

export async function signOut() {
  try {
    await api.authLogout();
    setMe(null);
    forget("cache.");
    toast(t("Signed out", "Çıkış yapıldı"));
  } catch (e) {
    toastError(e, t("Couldn’t sign out", "Çıkış yapılamadı"));
  }
}

/** Session commands failing with `unauthorized` mean the session expired. */
export function handleSessionError(e: unknown, what: string) {
  const err = toApiError(e);
  if (err.kind === "unauthorized") {
    setMe(null);
    toast(t("Your session expired", "Oturumun sona erdi"), { label: t("Sign in", "Giriş yap"), run: () => void signIn() });
  } else {
    toastError(err, what);
  }
}

export function useMe() {
  return useStore(auth, (s) => s.me);
}

export function useAuthReady() {
  return useStore(auth, (s) => s.ready);
}
