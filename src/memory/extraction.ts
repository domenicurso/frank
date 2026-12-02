import { client } from "@/client";
import { FRANK_MEMORY_BATCH_SIZE } from "@/runtime/limits";
import { extractMemoryWithModel } from "@/memory/extractionModel";
import { refreshSubjectProfile } from "@/memory/profiles";
import { learnSelfMemoryFromChannel } from "@/memory/self";
import { listFrankEventsForChannel, upsertMemoryEvidence } from "@/database/stateStore";
import type { DiscordEvent, PersistedEvent } from "@/conversation/eventTypes";
import type { MemorySubject } from "@/memory/types";
import type { VisibleMessage } from "@/conversation/contextTypes";

function humanMessages(events: PersistedEvent[]): VisibleMessage[] {
  const byId = new Map<string, Extract<DiscordEvent, { type: "message_create" }>>();
  for (const event of events) if (event.type === "message_create") byId.set(event.messageId, event);
  return [...byId.values()].map((event) => ({ id: event.messageId, authorId: event.authorId,
    authorName: event.authorName, authorUsername: event.authorUsername, content: event.content,
    mentionsBot: event.mentionsBot, mentionedUsers: event.mentionedUsers, mentionedChannels: event.mentionedChannels,
    replyToMessageId: event.replyToMessageId, replyPreview: event.replyPreview, attachments: event.attachments,
    createdAt: event.createdAt, fromBot: false }));
}

export async function extractMemoryFromChannel(guildId: string, channelId: string, sourceEventId: string,
  options: { abortSignal?: AbortSignal } = {}) {
  if (client.user) await learnSelfMemoryFromChannel({ guildId, channelId, identity: client.user, sourceEventId, ...options });
  const messages = humanMessages(await listFrankEventsForChannel(channelId, FRANK_MEMORY_BATCH_SIZE));
  const evidence = await extractMemoryWithModel(guildId, messages, sourceEventId, options);
  const subjects = new Map<string, MemorySubject>();
  for (const item of evidence ?? []) {
    const result = await upsertMemoryEvidence(item);
    if (result.changed) subjects.set(`${item.subjectType}:${item.subjectId}`, {
      guildId, subjectType: item.subjectType, subjectId: item.subjectId, displayName: item.displayName,
    });
  }
  for (const subject of subjects.values()) {
    options.abortSignal?.throwIfAborted();
    await refreshSubjectProfile(guildId, subject.subjectType, subject.subjectId, { displayName: subject.displayName, ...options });
  }
}

export function isDiscordMessageEvent(event: PersistedEvent): event is DiscordEvent {
  return event.type === "message_create" || event.type === "message_update" ||
    event.type === "message_delete" || event.type === "reaction_add";
}
