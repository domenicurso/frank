import type { AttentionDecision } from "@/conversation/attentionTypes";
import type { BurstPlan, InvalidationReason } from "@/character/types";
import type { MemorySubjectType } from "@/memory/types";

export type DiscordEvent =
  | {
      type: "message_create";
      eventKey: string;
      guildId: string;
      channelId: string;
      messageId: string;
      authorId: string;
      authorName: string;
      authorUsername: string;
      content: string;
      mentionsBot: boolean;
      repliesToBot?: boolean;
      mentionsUserIds: string[];
      mentionedUsers: Array<{
        id: string;
        username: string;
        displayName: string;
      }>;
      mentionedChannels: Array<{ id: string; name: string }>;
      replyToMessageId: string | null;
      replyPreview: {
        authorName: string;
        authorUsername: string;
        content: string;
      } | null;
      createdAt: string;
      attachments: Array<{ name: string; url: string; contentType: string }>;
    }
  | {
      type: "message_update";
      eventKey: string;
      guildId: string;
      channelId: string;
      messageId: string;
      oldContent: string | null;
      newContent: string;
      editedAt: string;
    }
  | {
      type: "message_delete";
      eventKey: string;
      guildId: string;
      channelId: string;
      messageId: string;
      authorId: string | null;
      authorName?: string | null;
      authorUsername?: string | null;
      content?: string | null;
      deletedAt: string;
    }
  | {
      type: "reaction_add";
      eventKey: string;
      guildId: string;
      channelId: string;
      messageId: string;
      userId: string;
      userName: string;
      userUsername: string;
      emoji: string;
      createdAt: string;
    };

export type SystemEvent =
  | {
      type: "response_decision";
      eventKey: string;
      channelId: string;
      decision: AttentionDecision;
      snapshotId: string | null;
      createdAt: string;
    }
  | {
      type: "burst_generated";
      eventKey: string;
      channelId: string;
      snapshotId: string;
      burstPlan: BurstPlan;
      createdAt: string;
    }
  | {
      type: "burst_sent";
      eventKey: string;
      channelId: string;
      snapshotId: string;
      messageIds: string[];
      createdAt: string;
    }
  | {
      type: "burst_aborted";
      eventKey: string;
      channelId: string;
      snapshotId: string;
      remainingChunks: string[];
      reason: InvalidationReason;
      createdAt: string;
    }
  | {
      type: "memory_corrected";
      eventKey: string;
      guildId: string;
      subjectType: MemorySubjectType;
      subjectId: string;
      evidenceId: string | null;
      action: "pin" | "suppress" | "forget" | "correct";
      createdAt: string;
    };

export type PersistedEvent = DiscordEvent | SystemEvent;
