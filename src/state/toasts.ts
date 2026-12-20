import type { ApiErrorKind } from "../api/types";
import { toApiError } from "../api/commands";
import { t } from "../lib/i18n";
import { createStore } from "../lib/store";

export type Toast = { id: number; text: string; action?: { label: string; run: () => void } };

export const toasts = createStore({ list: [] as Toast[] });

let seq = 0;
const timers = new Map<number, number>();

export function dismissToast(id: number) {
  window.clearTimeout(timers.get(id));
  timers.delete(id);
  toasts.set((s) => ({ list: s.list.filter((t) => t.id !== id) }));
}

export function toast(text: string, action?: Toast["action"], ms = 4200) {
  const same = toasts.get().list.find((t) => t.text === text);
  if (same) dismissToast(same.id);
  const id = ++seq;
  const list = [...toasts.get().list, { id, text, action }];
  for (const old of list.slice(0, -3)) dismissToast(old.id);
  toasts.set({ list: list.slice(-3) });
  timers.set(id, window.setTimeout(() => dismissToast(id), ms));
}

export const ERROR_COPY: Record<ApiErrorKind, { title: string; body: string }> = {
  network: {
    title: t("Couldn’t connect", "Bağlantı kurulamadı"),
    body: t("Check your internet connection and try again.", "İnternet bağlantını kontrol edip tekrar dene."),
  },
  notFound: {
    title: t("Not found", "Bulunamadı"),
    body: t("This content may have been removed or may never have existed.", "Bu içerik kaldırılmış ya da hiç var olmamış olabilir."),
  },
  unauthorized: {
    title: t("Sign-in required", "Giriş gerekiyor"),
    body: t("Your session expired. Sign in to continue.", "Oturumun sona ermiş. Devam etmek için giriş yap."),
  },
  blocked: {
    title: t("Kick rejected the request", "Kick isteği reddetti"),
    body: t("Try again later.", "Bir süre sonra tekrar dene."),
  },
  rateLimited: {
    title: t("Too many requests", "Çok fazla istek"),
    body: t("Kick is limiting requests for a moment. RustyKick keeps trying by itself.", "Kick kısa süreliğine istekleri sınırlıyor. RustyKick kendiliğinden denemeye devam ediyor."),
  },
  invalid: {
    title: t("Invalid request", "İstek geçersiz"),
    body: t("This action is unavailable right now.", "Bu işlem şu an yapılamıyor."),
  },
  internal: {
    title: t("Something went wrong", "Bir şeyler ters gitti"),
    body: t("Try again. This usually helps.", "Tekrar denemek genellikle işe yarar."),
  },
};

/** Toast for a failed action: one short sentence per error kind. */
export function toastError(e: unknown, what?: string) {
  const err = toApiError(e);
  const { title } = ERROR_COPY[err.kind];
  toast(what ? `${what}: ${title}` : title);
}
