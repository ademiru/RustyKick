import type { ChatMessage } from "../api/types";
 import { notificationsQuiet } from "./notifications";
import { prefs } from "./prefs";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = new Map<string, RegExp | null>();

/** One expression for a list of words; whole words only, Turkish letters included. */
function matcher(list: string[]): RegExp | null {
  const key = list.join("\n");
  let re = words.get(key);
  if (re === undefined) {
    const parts = list.map((w) => escape(w.trim().toLocaleLowerCase("tr"))).filter(Boolean);
    re = parts.length ? new RegExp(`(^|[^\\p{L}\\p{N}_])(${parts.join("|")})(?![\\p{L}\\p{N}_])`, "u") : null;
    if (words.size > 50) words.clear();
    words.set(key, re);
  }
  return re;
}

const textOf = (m: ChatMessage) =>
  m.tokens
    .map((t) => ("text" in t ? t.text : t.emote.name))
    .join("")
    .toLocaleLowerCase("tr");

/** The message speaks to me: a reply, an @mention, my name, or one of my highlight words. */
export function isMention(m: ChatMessage, me: string | null): boolean {
  const my = me?.toLowerCase() ?? null;
  if (my && m.user.username.toLowerCase() === my) return false;
  if (my && m.replyTo?.user.toLowerCase() === my) return true;
  const list = [...(my ? [my] : []), ...prefs.get().chatHighlights];
  return list.length > 0 && !!matcher(list)?.test(textOf(m));
}

export type ChatFilter = { users: string[]; words: string[]; bots: boolean; commands: boolean };

export function isFiltered(m: ChatMessage, f: ChatFilter): boolean {
  if (f.users.length && f.users.includes(m.user.username.toLowerCase())) return true;
  if (f.bots && (m.badges.some((b) => b.type === "bot") || /^(botrix|kickbot|streamelements|nightbot|fossabot)$/i.test(m.user.username)))
    return true;
  const text = f.commands || f.words.length ? textOf(m) : "";
  if (f.commands && /^![\p{L}\p{N}]/u.test(text.trimStart())) return true;
  return f.words.length > 0 && !!matcher(f.words)?.test(text);
}

let audio: AudioContext | null = null;
let lastChime = 0;

/** Two short soft notes; at most once every two seconds. */
export function chime() {
   if (Date.now() - lastChime < 2000 || notificationsQuiet()) return;
  lastChime = Date.now();
  audio ??= new AudioContext();
  const start = audio.currentTime;
  [660, 880].forEach((hz, i) => {
    const osc = audio!.createOscillator();
    const gain = audio!.createGain();
    const at = start + i * 0.09;
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.08, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
    osc.connect(gain).connect(audio!.destination);
    osc.start(at);
    osc.stop(at + 0.24);
  });
}
