import { arrayOf, isBool, isNum, isObj, isStr, load, persist } from "../lib/storage.ts";
import { createStore } from "../lib/store.ts";

/** Something worth finding again after its toast is gone. */
export type Note = {
  /** The same happening always has the same id, so it is never listed twice. */
  id: string;
  kind: "live" | "mention" | "reward";
  at: number;
  title: string;
  text: string | null;
  /** The channel it opens; a reward opens the rewards page. */
  slug: string | null;
  image: string | null;
  read: boolean;
};

const MAX_NOTES = 80;
const orNull = (v: unknown) => v === null || isStr(v);
const isNote = (v: unknown): v is Note =>
  isObj(v) && isStr(v.id) && (v.kind === "live" || v.kind === "mention" || v.kind === "reward") && isNum(v.at) &&
  isStr(v.title) && orNull(v.text) && orNull(v.slug) && orNull(v.image) && isBool(v.read);
const isOwner = (v: unknown): v is number | null => v === null || isNum(v);

export const inbox = createStore({
  inboxNotes: load("inboxNotes", [] as Note[], arrayOf(isNote)),
  /** Whose mentions and rewards these are. */
  inboxOwner: load("inboxOwner", null as number | null, isOwner),
});

persist(inbox);

export const unread = (notes: readonly Note[]) => notes.reduce((n, note) => n + (note.read ? 0 : 1), 0);

/** `read`: it happened in front of the viewer, so it is kept without counting as new. */
export function addNote(note: Omit<Note, "at" | "read">, at = Date.now(), read = false) {
  inbox.set((s) => s.inboxNotes.some((n) => n.id === note.id) ? {} : { inboxNotes: [{ ...note, at, read }, ...s.inboxNotes].slice(0, MAX_NOTES) });
}

export function readNotes() {
  inbox.set((s) => unread(s.inboxNotes) ? { inboxNotes: s.inboxNotes.map((n) => (n.read ? n : { ...n, read: true })) } : {});
}

export const removeNote = (id: string) => inbox.set((s) => ({ inboxNotes: s.inboxNotes.filter((n) => n.id !== id) }));
export const clearNotes = () => inbox.set({ inboxNotes: [] });

/** Another account must not read this one's mentions; signing out and back in keeps them. */
export function claimInbox(viewer: number | null) {
  if (viewer === null || viewer === inbox.get().inboxOwner) return;
  const { inboxOwner, inboxNotes } = inbox.get();
  inbox.set({ inboxOwner: viewer, inboxNotes: inboxOwner === null ? inboxNotes : inboxNotes.filter((n) => n.kind === "live") });
}
