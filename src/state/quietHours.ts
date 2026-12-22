export const isClockTime = (value: unknown): value is string =>
  typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Local wall time, start inclusive and end exclusive. Matching endpoints mute all day. */
export function inQuietHours(start: string, end: string, now: Date): boolean {
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return start < end ? time >= start && time < end : time >= start || time < end;
}
