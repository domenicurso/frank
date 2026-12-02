import { assessAttention } from "@/conversation/attentionClassifier";
import { decideAssessedAttention } from "@/conversation/attentionAssessment";
import type { AttentionDecision } from "@/conversation/attentionTypes";
import type { ChannelRuntimeProjection, VisibleMessage } from "@/conversation/contextTypes";
import type { FrankGuildSettings } from "@/configuration/types";

function decision(message: VisibleMessage | null, reason: AttentionDecision["reason"], respond: boolean): AttentionDecision {
  return { shouldRespond: respond, reason, targetMessageId: message?.id ?? null, opportunismScore: respond ? 1 : 0 };
}

export function decideAttention(
  runtime: ChannelRuntimeProjection,
  message: VisibleMessage | null,
  settings: FrankGuildSettings,
  botUserId: string,
): AttentionDecision {
  if (!settings.enabled || !message || message.fromBot) return decision(message, "disabled", false);
  if (settings.allowedMentions && message.mentionsBot) return decision(message, "direct_mention", true);
  const replied = runtime.visibleMessages.find((item) => item.id === message.replyToMessageId);
  if (settings.allowedReplies && (message.repliesToBot || replied?.fromBot ||
      (message.replyToMessageId !== null && message.replyToMessageId === runtime.lastBotMessageId))) {
    return decision(message, "reply_to_bot", true);
  }
  const tail: VisibleMessage[] = [];
  for (const item of [...runtime.visibleMessages].reverse()) {
    if (item.authorId !== message.authorId || item.authorId === botUserId) break;
    if (Date.parse(message.createdAt) - Date.parse(item.createdAt) > 10_000) break;
    tail.push(item);
  }
  if (tail.some((item) => (settings.allowedMentions && item.mentionsBot) ||
      (settings.allowedReplies && item.repliesToBot))) return decision(message, "continuation", true);
  const sinceBot = runtime.lastBotSentAt ? Date.now() - Date.parse(runtime.lastBotSentAt) : Infinity;
  return decision(message, sinceBot < settings.cooldownSeconds * 1_000 ? "cooldown" : "insufficient_signal", false);
}

export async function decideAttentionWithClassifier(
  runtime: ChannelRuntimeProjection,
  message: VisibleMessage | null,
  settings: FrankGuildSettings,
  botUserId: string,
): Promise<AttentionDecision> {
  const base = decideAttention(runtime, message, settings, botUserId);
  if (!message || base.shouldRespond || base.reason === "disabled") return base;
  const facts = await assessAttention({ visibleMessages: runtime.visibleMessages, focusMessages: [message] }, new AbortController().signal);
  const action = decideAssessedAttention({ assessment: facts, settings, coolingDown: base.reason === "cooldown" });
  return decision(message, action === "respond" ? "continuation" : "insufficient_signal", action === "respond");
}
