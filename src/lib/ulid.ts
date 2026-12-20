const DIGITS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A ULID: 10 characters of time, then 16 random ones. Kick requires this form for point transactions. */
export function ulid(now = Date.now()): string {
  let time = "";
  for (let i = 0, left = now; i < 10; i++, left = Math.floor(left / 32)) time = DIGITS[left % 32] + time;
  return time + Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => DIGITS[b % 32]).join("");
}
