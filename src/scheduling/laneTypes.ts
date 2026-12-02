import type { ConcernSnapshot, BurstChunk } from "@/character/types";
import type { PendingIntentContext } from "@/conversation/contextTypes";

export type LaneStatus = "idle" | "queued" | "generating" | "sending";

export type ConcernStatus =
  | "queued"
  | "generating"
  | "sent"
  | "merged"
  | "dismissed"
  | "cancelled"
  | "failed";

export type TurnStatus = "planned" | "streaming" | "sent" | "aborted" | "failed";

export type LaneKey = string;

export type ConcernReasonCode =
  | "direct_mention"
  | "reply_to_bot"
  | "continuation"
  | "bare_summon"
  | "reaction_added"
  | "message_edited"
  | "message_deleted";

export type ConcernDecision =
  | {
      action: "queue_new_concern";
      laneKey: LaneKey;
      reasonCode: ConcernReasonCode;
      settleAt: string;
    }
  | {
      action: "merge_into_lane";
      laneKey: LaneKey;
      reasonCode: ConcernReasonCode;
      settleAt: string;
    }
  | {
      action: "defer_after_active_turn";
      laneKey: LaneKey;
      reasonCode: ConcernReasonCode;
      settleAt: string;
    }
  | {
      action: "dismiss_as_context";
      laneKey: null;
      reasonCode: "continuation" | "bare_summon";
      settleAt: null;
    };

export type ChannelControl = {
  guildId: string;
  channelId: string;
  channelRevision: number;
  lastSeenEventId: string | null;
  lastHumanMessageId: string | null;
  lastHumanMessageAt: string | null;
  lastBotMessageId: string | null;
  lastBotSentAt: string | null;
  activeIntentId: string | null;
  activeIntentRevision: number | null;
  activeSnapshotId: string | null;
  activeSnapshotCreatedAt: string | null;
  pendingSettleAt: string | null;
  updatedAt: string;
};

export type ConversationLane = {
  laneKey: LaneKey;
  guildId: string;
  channelId: string;
  authorId: string;
  replyRootMessageId: string | null;
  status: LaneStatus;
  activeConcernId: string | null;
  activeTurnId: string | null;
  lastHumanActivityAt: string | null;
  lastBotActivityAt: string | null;
  updatedAt: string;
};

export type Concern = {
  id: string;
  laneKey: LaneKey;
  channelId: string;
  guildId: string;
  sourceEventIds: string[];
  sourceMessageIds: string[];
  focusAuthorId: string;
  anchorMessageId: string | null;
  status: ConcernStatus;
  supersededByConcernId: string | null;
  reasonCode: ConcernReasonCode;
  attemptCount: number;
  snapshotId: string | null;
  snapshotCreatedAt: string | null;
  snapshot: ConcernSnapshot | null;
  createdAt: string;
  updatedAt: string;
};

export type Turn = {
  id: string;
  concernId: string;
  laneKey: LaneKey;
  channelId: string;
  guildId: string;
  status: TurnStatus;
  plannedChunks: BurstChunk[];
  sentChunkCount: number;
  pendingIntentContext: PendingIntentContext | null;
  createdAt: string;
  updatedAt: string;
};
