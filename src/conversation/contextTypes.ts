import type { LaneKey } from "@/scheduling/laneTypes";

export type VisibleReaction = {
  userId: string;
  userName: string;
  userUsername: string;
  emoji: string;
  createdAt: string;
};

export type VisibleMessage = {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  content: string;
  mentionsBot: boolean;
  repliesToBot?: boolean;
  mentionedUsers?: Array<{
    id: string;
    username: string;
    displayName: string;
  }>;
  mentionedChannels?: Array<{ id: string; name: string }>;
  replyToMessageId: string | null;
  replyPreview?: {
    authorName: string;
    authorUsername: string;
    content: string;
  } | null;
  attachments?: Array<{ name: string; contentType: string; url: string }>;
  reactions?: VisibleReaction[];
  lastEdit?: {
    oldContent: string | null;
    editedAt: string;
  } | null;
  createdAt: string;
  fromBot: boolean;
};

export type SnapshotFocusEvent =
  | {
      type: "message_update";
      messageId: string;
      oldContent: string | null;
      newContent: string;
      editedAt: string;
    }
  | {
      type: "message_delete";
      messageId: string;
      authorId: string | null;
      authorName: string | null;
      authorUsername: string | null;
      content: string | null;
      deletedAt: string;
    }
  | {
      type: "reaction_add";
      messageId: string;
      userId: string;
      userName: string;
      userUsername: string;
      emoji: string;
      createdAt: string;
    };

export type PendingIntentContext = {
  snapshotId: string;
  anchorMessageId: string | null;
  interruptedAt: string;
  remainingChunks: string[];
  laneKey?: LaneKey;
  turnId?: string | null;
};

export type ChannelRuntimeProjection = {
  guildId: string;
  channelId: string;
  visibleMessages: VisibleMessage[];
  recentEventIds: string[];
  activeIntentId: string | null;
  activeIntentRevision: number | null;
  activeSnapshotId: string | null;
  activeSnapshotCreatedAt: string | null;
  activeJobId: string | null;
  lastBotMessageId: string | null;
  lastBotSentAt: string | null;
  lastMentionAt: string | null;
  pendingIntent: PendingIntentContext | null;
  lastResponseEventId: string | null;
  lastHumanMessageAt: string | null;
};
