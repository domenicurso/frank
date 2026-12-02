export type AttentionMode = "conversation-aware" | "opportunistic";

export type AttentionReason =
  | "direct_mention"
  | "reply_to_bot"
  | "continuation"
  | "opportunistic_question"
  | "opportunistic_active_room"
  | "cooldown"
  | "insufficient_signal"
  | "disabled";

export type AttentionDecision = {
  shouldRespond: boolean;
  reason: AttentionReason;
  targetMessageId: string | null;
  opportunismScore: number;
};
