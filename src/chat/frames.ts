import type { ChatMessage } from "../api/types";

/** Badges a message can be framed for, the most telling first: one message gets one frame. */
export const FRAMES = ["broadcaster", "moderator", "vip", "og", "founder", "subscriber", "sub_gifter", "verified"] as const;
export type Frame = (typeof FRAMES)[number];

export const frameOf = (m: ChatMessage, on: readonly string[]): Frame | undefined =>
  on.length ? FRAMES.find((f) => on.includes(f) && m.badges.some((b) => b.type === f)) : undefined;
