import { api } from "../api/commands";
import type { ChatMessage } from "../api/types";
import { t } from "../lib/i18n";
import { handleSessionError } from "../state/auth";
import { applyModes, type ChatTarget } from "../state/chat";
import { toast } from "../state/toasts";

export const minutesText = (m: number) =>
  m % 1440 === 0 ? t(`${m / 1440} d`, `${m / 1440} gün`) : m % 60 === 0 ? t(`${m / 60} h`, `${m / 60} sa`) : t(`${m} min`, `${m} dk`);

/** People Kick does not let moderators punish; their messages carry the badge. */
export const isProtected = (m: ChatMessage, me: string | null) =>
  m.user.username.toLowerCase() === me?.toLowerCase() || m.badges.some((b) => b.type === "broadcaster" || b.type === "moderator" || b.type === "staff");

const running = new Set<string>();

/** Acts at once and offers to take it back, instead of asking first. */
export async function punish(slug: string, username: string, action: "timeout" | "ban" | "unban", minutes: number | null = null, reason: string | null = null) {
  const key = `${slug}:${username.toLowerCase()}`;
  if (running.has(key)) return;
  running.add(key);
  try {
    await api.moderate(slug, username, action, minutes, reason);
    const done = action === "ban" ? t(`@${username} banned`, `@${username} yasaklandı`)
      : action === "unban" ? t(`Restriction lifted for @${username}`, `@${username} için kısıtlama kaldırıldı`)
      : t(`@${username} timed out for ${minutesText(minutes!)}`, `@${username} ${minutesText(minutes!)} susturuldu`);
    toast(done, action === "unban" ? undefined : { label: t("Undo", "Geri al"), run: () => void punish(slug, username, "unban") }, 8000);
  } catch (e) {
    handleSessionError(e, t(`Couldn't act on @${username}`, `@${username} için işlem yapılamadı`));
  } finally {
    running.delete(key);
  }
}

export type Command =
  | { do: "timeout"; user: string; minutes: number; reason: string | null }
  | { do: "ban"; user: string; reason: string | null }
  | { do: "unban"; user: string }
  | { do: "mode"; mode: "slow" | "followers" | "subscribers" | "emotes"; on: boolean; value: number | null }
  | { do: "clear" }
  | { do: "help"; usage: string };

/** Commands a moderator can type, as kick.com names them. */
export const COMMANDS = [
  ["/timeout", "/timeout @user 10"],
  ["/ban", "/ban @user"],
  ["/unban", "/unban @user"],
  ["/clear", "/clear"],
  ["/slow", "/slow 10 · /slow off"],
  ["/followonly", "/followonly 10 · /followonly off"],
  ["/subonly", "/subonly on · /subonly off"],
  ["/emoteonly", "/emoteonly on · /emoteonly off"],
] as const;

/** `null` for anything that is not one of our commands: it goes to chat as typed. */
export function parseCommand(text: string): Command | null {
  const [name, ...args] = text.trim().split(/\s+/);
  const usage = COMMANDS.find(([c]) => c === name.toLowerCase())?.[1];
  if (!usage) return null;
  const help: Command = { do: "help", usage };
  const user = args[0]?.replace(/^@/, "") ?? "";
  const named = /^[A-Za-z0-9_-]{1,100}$/.test(user);
  const whole = (s: string | undefined) => (s && /^\d{1,5}$/.test(s) ? Number(s) : null);
  const off = args[0]?.toLowerCase() === "off";
  switch (name.toLowerCase()) {
    case "/timeout": {
      const given = whole(args[1]);
      const minutes = given ?? 10;
      if (!named || minutes < 1 || minutes > 10_080) return help;
      return { do: "timeout", user, minutes, reason: args.slice(given === null ? 1 : 2).join(" ").slice(0, 255) || null };
    }
    case "/ban":
      return named ? { do: "ban", user, reason: args.slice(1).join(" ").slice(0, 255) || null } : help;
    case "/unban":
      return named ? { do: "unban", user } : help;
    case "/clear":
      return args.length ? help : { do: "clear" };
    case "/slow":
    case "/followonly": {
      const mode = name.toLowerCase() === "/slow" ? "slow" : "followers";
      if (off) return { do: "mode", mode, on: false, value: null };
      const value = args[0] === undefined || args[0].toLowerCase() === "on" ? (mode === "slow" ? 5 : 0) : whole(args[0]);
      const ok = value !== null && (mode === "slow" ? value >= 1 && value <= 120 : value <= 10_080);
      return ok ? { do: "mode", mode, on: true, value } : help;
    }
    default: {
      const on = args[0] === undefined || args[0].toLowerCase() === "on";
      if (!on && !off) return help;
      return { do: "mode", mode: name.toLowerCase() === "/subonly" ? "subscribers" : "emotes", on, value: null };
    }
  }
}

export async function runCommand(c: Command, target: Pick<ChatTarget, "channelId" | "slug">) {
  if (c.do === "help") toast(`${t("Usage", "Kullanım")}: ${c.usage}`);
  else if (c.do === "clear") {
    try {
      await api.chatClear(target.slug);
    } catch (e) {
      handleSessionError(e, t("Couldn't clear the chat", "Sohbet temizlenemedi"));
    }
  } else if (c.do === "mode") {
    try {
      applyModes(target.channelId, await api.chatMode(target.channelId, c.mode, c.on, c.value));
    } catch (e) {
      handleSessionError(e, t("Couldn't change the chat mode", "Sohbet modu değiştirilemedi"));
    }
  } else await punish(target.slug, c.user, c.do, c.do === "timeout" ? c.minutes : null, c.do === "unban" ? null : c.reason);
}
