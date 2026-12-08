import { FRANK_BURST_SETTLE_MS, FRANK_DIRECT_SETTLE_MS } from "@/runtime/limits";
import type { DiscordEvent } from "./eventTypes";

type IncomingMessage = Pick<Extract<DiscordEvent, { type: "message_create" }>, "mentionsBot" | "repliesToBot">;

export function settleDelayMs(message: IncomingMessage): number {
  const minimum = message.mentionsBot || message.repliesToBot ? FRANK_DIRECT_SETTLE_MS : FRANK_BURST_SETTLE_MS;
  const maximum = message.mentionsBot || message.repliesToBot ? FRANK_BURST_SETTLE_MS : 2 * FRANK_BURST_SETTLE_MS;
  return minimum + Math.floor(Math.random() * (maximum - minimum));
}
