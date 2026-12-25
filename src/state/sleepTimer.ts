import { t } from "../lib/i18n";
import { createStore } from "../lib/store";
import { pause } from "./player";
import { toast } from "./toasts";

/** When playback pauses by itself, in epoch milliseconds; null = it doesn't. */
export const sleepTimer = createStore({ until: null as number | null, minutes: 0 });

let timer = 0;

/** 0 turns it off. */
export function sleepIn(minutes: number) {
  window.clearTimeout(timer);
  if (!minutes) {
    sleepTimer.set({ until: null, minutes: 0 });
    return;
  }
  const ms = minutes * 60_000;
  sleepTimer.set({ until: Date.now() + ms, minutes });
  timer = window.setTimeout(() => {
    sleepTimer.set({ until: null, minutes: 0 });
    pause();
    toast(t("Paused by the sleep timer", "Uyku zamanlayıcısı oynatmayı durdurdu"));
  }, ms);
}
