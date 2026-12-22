import { api, toApiError } from "../api/commands";
import { on } from "../api/events";
import type { Me } from "../api/types";
import { t } from "../lib/i18n";
import { forget } from "../lib/storage";
import { createStore, useStore } from "../lib/store";
import { invalidate } from "../lib/query";
import { toast, toastError } from "./toasts";
import { restoreSession } from "./sessionRestore.ts";

export const auth = createStore({
  me: null as Me | null,
  /** false until auth_status answered once; session UI waits for it to avoid a signed-out flash. */
  ready: false,
  signingIn: false,
  reconnecting: false,
});

let cancelRestore: (() => void) | undefined;
let retryRestore: (() => void) | undefined;

export function retrySession() {
  retryRestore?.();
}

function setMe(me: Me | null) {
  const prev = auth.get().me;
  cancelRestore?.();
  auth.set({ me, ready: true, reconnecting: false });
  if (prev?.id !== me?.id) {
    invalidate("followed");
    invalidate("emotes:");
    invalidate("channel:");
  }
}

export function initAuth(): () => void {
  const off = on("auth:changed", setMe);
  const restore = restoreSession(api.authStatus, setMe, () => auth.set({ reconnecting: true }));
  cancelRestore = restore.cancel;
  retryRestore = restore.retry;
  window.addEventListener("online", retrySession);
  return () => {
    restore.cancel();
    off();
    window.removeEventListener("online", retrySession);
    cancelRestore = retryRestore = undefined;
  };
}

export async function signIn(google = false): Promise<boolean> {
  if (auth.get().signingIn) return false;
  auth.set({ signingIn: true });
  try {
    const me = await api.authLogin(google);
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

/** Only the backend's identity check can invalidate the account, not a channel permission error. */
export function handleSessionError(e: unknown, what: string) {
  const err = toApiError(e);
  if (err.kind === "unauthorized" && auth.get().me) {
    toast(t("Kick didn’t authorize this action.", "Kick bu işleme izin vermedi."));
  } else if (err.kind === "unauthorized") {
    toast(t("Sign in to continue", "Devam etmek için giriş yap"), { label: t("Sign in", "Giriş yap"), run: () => void signIn() });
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
