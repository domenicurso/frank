import type { AttentionMode } from "@/conversation/attentionTypes";

export type FrankGuildSettings = {
  enabled: boolean;
  attentionMode: AttentionMode;
  opportunismLevel: number;
  reactionsEnabled: boolean;
  burstResponsesEnabled: boolean;
  maxBurstMessages: number;
  cooldownSeconds: number;
  allowedMentions: boolean;
  allowedReplies: boolean;
};
