import type { ResponseSnapshot } from "@/character/types";
import type { LaneKey } from "@/scheduling/laneTypes";

export const FRANK_JOB_TYPES = [
  "runtime_update",
  "response_decision",
  "character_generation",
  "memory_extraction",
] as const;

export type FrankJobType = (typeof FRANK_JOB_TYPES)[number];

export const FRANK_QUEUE_NAMES = [
  "lane_update",
  "lane_generate",
  "lane_followup",
  "memory_refresh",
  "runtime_update",
  "settle_channel",
  "generate_intent",
  "memory_extraction",
] as const;

export type FrankQueueName = (typeof FRANK_QUEUE_NAMES)[number];

export type QueueItemState = "pending" | "leased" | "completed" | "cancelled";

export type RuntimeUpdateJob = {
  eventId: string;
};

export type ResponseDecisionJob = {
  channelId: string;
  guildId: string;
  sourceEventId: string;
};

export type CharacterGenerationJob = {
  snapshot: ResponseSnapshot;
  responseDecisionAt: string;
};

export type MemoryExtractionJob = {
  guildId: string;
  channelId: string;
  sourceEventId: string;
};

export type SettleChannelJob = {
  guildId: string;
  channelId: string;
  sourceEventId: string;
  channelRevision: number;
};

export type GenerateIntentJob = {
  guildId: string;
  channelId: string;
  intentId: string;
  channelRevision: number;
  responseDecisionAt: string;
};

export type LaneUpdateJob = {
  eventId: string;
};

export type LaneGenerateJob = {
  guildId: string;
  channelId: string;
  laneKey: LaneKey;
  concernId: string;
  decisionCompletedAt: string;
};

export type LaneFollowupJob = {
  guildId: string;
  channelId: string;
  laneKey: LaneKey;
};

export type MemoryRefreshJob = {
  guildId: string;
  channelId: string;
  sourceEventId: string;
};

export type QueueItemPayload =
  | RuntimeUpdateJob
  | SettleChannelJob
  | GenerateIntentJob
  | MemoryExtractionJob
  | LaneUpdateJob
  | LaneGenerateJob
  | LaneFollowupJob
  | MemoryRefreshJob;

export type QueueItem = {
  id: string;
  queueName: FrankQueueName;
  channelId: string | null;
  guildId: string | null;
  laneKey?: LaneKey | null;
  concernId?: string | null;
  turnId?: string | null;
  intentId: string | null;
  dedupeKey: string | null;
  state: QueueItemState;
  availableAt: string;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  attempts: number;
  payload: QueueItemPayload;
  createdAt: string;
  updatedAt: string;
};

export type QueueLease = QueueItem & {
  leaseOwner: string;
  leaseExpiresAt: string;
};

export type FrankJobPayload =
  | RuntimeUpdateJob
  | ResponseDecisionJob
  | CharacterGenerationJob
  | MemoryExtractionJob;
