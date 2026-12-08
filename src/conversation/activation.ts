import { FRANK_CONTINUATION_WINDOW_MS } from "@/runtime/limits";
import { emitTrace } from "@/diagnostics/trace";
import { assessAttention } from "@/conversation/attentionClassifier";
import { isIgnoredSnapshot } from "@/configuration/ignorePolicy";
import { decideAssessedAttention, isExplicitlyAddressed } from "@/conversation/attentionAssessment";
import type { ChannelRuntimeProjection } from "@/conversation/contextTypes";
import type { FrankGuildSettings } from "@/configuration/types";
import type { ResponseSnapshot } from "@/character/types";

export function isAttentionCandidate(runtime: ChannelRuntimeProjection, settings: FrankGuildSettings): boolean {
  return settings.enabled && ((settings.attentionMode === "opportunistic" && settings.opportunismLevel > 0) ||
    (runtime.lastBotSentAt !== null && Date.now() - Date.parse(runtime.lastBotSentAt) < FRANK_CONTINUATION_WINDOW_MS));
}

export async function assessSettledTurn(options: {
  snapshot: ResponseSnapshot;
  settings: FrankGuildSettings;
  runtime: ChannelRuntimeProjection;
  signal: AbortSignal;
}): Promise<"respond" | "ignore" | "wait"> {
  if (!options.settings.enabled) return "ignore";
  if (await isIgnoredSnapshot(options.snapshot)) return "ignore";
  const reason = options.snapshot.attentionDecision.reason;
  if (reason === "direct_mention" && !options.settings.allowedMentions) return "ignore";
  if (reason === "reply_to_bot" && !options.settings.allowedReplies) return "ignore";
  if (isExplicitlyAddressed(options.snapshot)) {
    emitTrace({ guildId: options.snapshot.guildId, channelId: options.snapshot.channelId, phase: "attention",
      turnId: options.snapshot.id, targetMessageId: options.snapshot.anchorMessageId },
      { kind: "decision", label: "Direct address", data: { action: "respond", reason } });
    return "respond";
  }
  if (!isAttentionCandidate(options.runtime, options.settings) || !hasAmbientSignal(options.snapshot)) return "ignore";
  try {
    const assessment = await assessAttention(options.snapshot, options.signal);
    return decideAssessedAttention({
      assessment,
      settings: options.settings,
      coolingDown: options.runtime.lastBotSentAt !== null &&
        Date.now() - Date.parse(options.runtime.lastBotSentAt) < options.settings.cooldownSeconds * 1000,
    });
  } catch (error) {
    if (options.signal.aborted) throw error;
    console.error("[Frank] Attention assessment unavailable", error);
    // Uncertain ambient attention must not escalate a failed check into a writer call.
    return "ignore";
  }
}

function hasAmbientSignal(snapshot: ResponseSnapshot): boolean {
  const focus = snapshot.focusMessages ?? snapshot.visibleMessages.filter(message => message.id === snapshot.anchorMessageId);
  return focus.some(message => {
    const parent = snapshot.visibleMessages.find(previous => previous.id === message.replyToMessageId);
    if (parent && !parent.fromBot) return false;
    if (message.attachments?.length) return true;
    return message.content.trim().length > 0 && !/^(?:lol|lmao|lmfao|haha|ok|okay|k|thanks|thank you|ty|gn|goodnight)[.!\s]*$/i.test(message.content.trim());
  });
}
