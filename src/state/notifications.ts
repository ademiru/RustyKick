import { isBool, load, persist } from "../lib/storage";
import { createStore } from "../lib/store";
import { inQuietHours, isClockTime } from "./quietHours";

export const notifications = createStore({
  quietEnabled: load("quietEnabled", false, isBool),
  quietStart: load("quietStart", "22:00", isClockTime),
  quietEnd: load("quietEnd", "08:00", isClockTime),
});
persist(notifications);

export function notificationsQuiet(): boolean {
  const { quietEnabled, quietStart, quietEnd } = notifications.get();
  return quietEnabled && inQuietHours(quietStart, quietEnd, new Date());
}
