import { listen } from "@tauri-apps/api/event";
import type { EventMap } from "./types";

export type EventName = keyof EventMap;

/**
 * Subscribes to a backend event. Returns a synchronous disposer so it can be
 * used directly as a React effect cleanup even before `listen` resolves.
 */
export function on<K extends EventName>(name: K, cb: (payload: EventMap[K]) => void): () => void {
  let disposed = false;
  let unlisten: (() => void) | null = null;
  listen<EventMap[K]>(name, (e) => {
    if (!disposed) cb(e.payload);
  }, { target: "main" }).then((fn) => {
    if (disposed) fn();
    else unlisten = fn;
  });
  return () => {
    disposed = true;
    unlisten?.();
  };
}
