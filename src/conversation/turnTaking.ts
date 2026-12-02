import { setTimeout } from "node:timers/promises";
import { estimateTypingMs } from "@/character/burst";

const typingUsers = new Map<string, Map<string, number>>();
const TYPING_EXPIRY_MS = 6_000;
const MAX_TURN_WAIT_MS = 2_000;

export function recordHumanTyping(channelId: string, userId: string, now = Date.now()): void {
  for (const [channel, users] of typingUsers) {
    for (const [user, at] of users) if (now - at >= TYPING_EXPIRY_MS) users.delete(user);
    if (!users.size) typingUsers.delete(channel);
  }
  const users = typingUsers.get(channelId) ?? new Map<string, number>();
  users.set(userId, now);
  typingUsers.set(channelId, users);
}

export function clearHumanTyping(channelId: string, userId: string): void {
  typingUsers.get(channelId)?.delete(userId);
}

export function relevantTypingWait(channelId: string, userIds: string[], now = Date.now()): number {
  const users = typingUsers.get(channelId);
  if (!users) return 0;
  const latest = Math.max(0, ...userIds.map((id) => users.get(id) ?? 0));
  return Math.max(0, Math.min(MAX_TURN_WAIT_MS, latest + TYPING_EXPIRY_MS - now));
}

export async function waitForTurn(channelId: string, userIds: string[], signal: AbortSignal): Promise<void> {
  const deadline = Date.now() + MAX_TURN_WAIT_MS;
  while (Date.now() < deadline && relevantTypingWait(channelId, userIds) > 0) {
    await setTimeout(Math.min(200, deadline - Date.now()), undefined, { signal });
  }
  signal.throwIfAborted();
}

export function responsePause(options: { text: string; isFirst: boolean; elapsedMs: number; variation: number }): number {
  const readingMs = options.isFirst ? 900 + options.variation * 700 : 250 + options.variation * 350;
  return Math.max(0, readingMs + estimateTypingMs(options.text) - options.elapsedMs);
}
