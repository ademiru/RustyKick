import type { ApiErrorKind } from "../api/types";
import { toApiError } from "../api/commands";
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
  network: { title: "Bağlantı kurulamadı", body: "İnternet bağlantını kontrol edip tekrar dene." },
  notFound: { title: "Bulunamadı", body: "Bu içerik kaldırılmış ya da hiç var olmamış olabilir." },
  unauthorized: { title: "Giriş gerekiyor", body: "Oturumun sona ermiş. Devam etmek için giriş yap." },
  blocked: { title: "Kick isteği reddetti", body: "Bir süre sonra tekrar dene." },
  rateLimited: { title: "Çok fazla istek", body: "Birkaç saniye bekleyip tekrar dene." },
  invalid: { title: "İstek geçersiz", body: "Bu işlem şu an yapılamıyor." },
  internal: { title: "Bir şeyler ters gitti", body: "Tekrar denemek genellikle işe yarar." },
};

/** Toast for a failed action: one short sentence per error kind. */
export function toastError(e: unknown, what?: string) {
  const err = toApiError(e);
  const head = what ? `${what}: ` : "";
  toast(head + ERROR_COPY[err.kind].title.toLowerCase().replace(/^./, (c) => (head ? c : c.toUpperCase())));
}
