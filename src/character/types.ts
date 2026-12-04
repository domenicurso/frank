import type { LaneKey } from "@/scheduling/laneTypes";
import type { VisibleMessage, SnapshotFocusEvent, PendingIntentContext } from "@/conversation/contextTypes";
import type { SnapshotMemoryBlock } from "@/memory/types";
import type { AttentionDecision } from "@/conversation/attentionTypes";

export type IntentStatus =
  | "pending"
  | "generating"
  | "sending"
  | "sent"
  | "superseded"
  | "aborted"
  | "invalidated";

export type InterruptPolicy = "default";

export type ConcernSnapshot = {
  sharedGifs?: import("@/media/sharedGifs").SharedGif[];
  id: string;
  concernId?: string;
  laneKey?: LaneKey;
  guildId: string;
  channelId: string;
  createdAt: string;
  anchorMessageId: string | null;
  focusAuthorId?: string;
  focusMessages?: VisibleMessage[];
  focusEvents?: SnapshotFocusEvent[];
  visibleMessages: VisibleMessage[];
  conversationHistory?: VisibleMessage[];
  pendingIntentContext?: PendingIntentContext | null;
  pendingIntent: PendingIntentContext | null;
  memory: SnapshotMemoryBlock[];
  attentionDecision: AttentionDecision;
};

export type ResponseSnapshot = ConcernSnapshot;

export type ConversationIntent = {
  id: string;
  channelId: string;
  guildId: string;
  sourceEventId: string;
  sourceMessageId: string | null;
  channelRevision: number;
  snapshotId: string;
  snapshotCreatedAt: string;
  snapshot: ResponseSnapshot;
  status: IntentStatus;
  interruptPolicy: InterruptPolicy | string;
  abortReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BurstChunk = {
  text: string;
  pauseMs?: number;
};

export type BurstPlan = {
  chunks: BurstChunk[];
  reactionEmoji?: string | null;
};

export type BurstExecutionState = {
  snapshotId: string;
  sentMessageIds: string[];
  currentChunkIndex: number;
  totalChunks: number;
};

export type InvalidationReason =
  | "message_deleted"
  | "message_edited"
  | "new_direct_message"
  | "new_reply"
  | "channel_shift"
  | "manual_abort"
  | "worker_timeout"
  | "worker_shutdown";
