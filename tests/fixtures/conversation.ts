import type { ChannelRuntimeProjection, VisibleMessage } from "@/conversation/contextTypes";
import type { FrankGuildSettings } from "@/configuration/types";
import type { ResponseSnapshot } from "@/character/types";

export const conversationSettings: FrankGuildSettings = {
  enabled: true, attentionMode: "conversation-aware", opportunismLevel: 15,
  reactionsEnabled: true, burstResponsesEnabled: true, maxBurstMessages: 5,
  cooldownSeconds: 60, allowedMentions: true, allowedReplies: true,
};

export function conversationMessage(overrides: Partial<VisibleMessage> = {}): VisibleMessage {
  return { id: "human", authorId: "dom", authorName: "dom", authorUsername: "dom",
    content: "youre so forced", fromBot: false, mentionsBot: false,
    replyToMessageId: null, createdAt: new Date().toISOString(), ...overrides };
}

export function conversationSnapshot(): ResponseSnapshot {
  const frank = conversationMessage({ id: "frank", authorId: "bot", fromBot: true,
    content: "5 months and you open with a performance review",
    createdAt: new Date(Date.now() - 5 * 60_000).toISOString() });
  const human = conversationMessage();
  return { id: "snapshot", guildId: "guild", channelId: "channel", createdAt: human.createdAt,
    anchorMessageId: human.id, visibleMessages: [frank, human], focusMessages: [human],
    pendingIntent: null, memory: [], attentionDecision: { shouldRespond: true,
      reason: "continuation", targetMessageId: human.id, opportunismScore: 1 } };
}

export function conversationRuntime(snapshot: ResponseSnapshot): ChannelRuntimeProjection {
  return { guildId: snapshot.guildId, channelId: snapshot.channelId,
    visibleMessages: snapshot.visibleMessages, recentEventIds: [], activeIntentId: null,
    activeIntentRevision: null, activeSnapshotId: null, activeSnapshotCreatedAt: null,
    activeJobId: null, lastBotMessageId: "frank", lastBotSentAt: snapshot.visibleMessages[0]?.createdAt ?? null,
    lastMentionAt: null, pendingIntent: null, lastResponseEventId: null, lastHumanMessageAt: snapshot.createdAt };
}
