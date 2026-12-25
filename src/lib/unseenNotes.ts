/**
 * The notes somebody has not read yet, newest first. `seen` is the version they last read about;
 * without one, or with one too old to be listed, only the newest notes count.
 */
export function unseenNotes<N extends { version: string }>(notes: readonly N[], running: string, seen: string): N[] {
  // Notes for another version would announce something this build may not have.
  if (seen === running || notes[0]?.version !== running) return [];
  const read = notes.findIndex((n) => n.version === seen);
  return notes.slice(0, read < 0 ? 1 : read);
}
