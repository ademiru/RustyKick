import { isBool, load, persist } from "../lib/storage";
import { createStore } from "../lib/store";
import { inQuietHours, isClockTime } from "./quietHours";

export const NOTIFICATION_DEFAULTS = { quietEnabled: false, quietStart: "22:00", quietEnd: "08:00" };

export const notifications = createStore({
  quietEnabled: load("quietEnabled", NOTIFICATION_DEFAULTS.quietEnabled, isBool),
  quietStart: load("quietStart", NOTIFICATION_DEFAULTS.quietStart, isClockTime),
  quietEnd: load("quietEnd", NOTIFICATION_DEFAULTS.quietEnd, isClockTime),
});
persist(notifications);

export function notificationsQuiet(): boolean {
  const { quietEnabled, quietStart, quietEnd } = notifications.get();
  return quietEnabled && inQuietHours(quietStart, quietEnd, new Date());
}
