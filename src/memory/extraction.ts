import { learnPersonName } from "@/memory/identity/learning";
import { applyMemoryProposal } from "@/memory/agentStore";
import { checkpointMemory, unseenMemoryMessages } from "@/memory/checkpoint";
import { client } from "@/client";
import { FRANK_MEMORY_BATCH_SIZE } from "@/runtime/limits";
import { extractMemoryWithModel } from "@/memory/extractionModel";
import { learnSelfMemoryFromChannel } from "@/memory/self";
import { getChannelRuntime } from "@/database/stateStore";
import type { DiscordEvent, PersistedEvent } from "@/conversation/eventTypes";

export async function extractMemoryFromChannel(guildId: string, channelId: string, sourceEventId: string,
  options: { abortSignal?: AbortSignal } = {}) {
  if (client.user) await learnSelfMemoryFromChannel({ guildId, channelId, identity: client.user, sourceEventId, ...options });
  const runtime = await getChannelRuntime(guildId, channelId);
  const messages = runtime.visibleMessages.filter(message => !message.fromBot).slice(-FRANK_MEMORY_BATCH_SIZE);
  const fresh = await unseenMemoryMessages(guildId, channelId, messages);
  if (!fresh.length) return;
  const evidence = await extractMemoryWithModel(guildId, fresh, { ...options, contextMessages: messages, channelId });
  if (evidence === null) return;
  for (const name of evidence.names) await learnPersonName(guildId, name, messages);
  for (const item of evidence.memories) {
    options.abortSignal?.throwIfAborted();
    await applyMemoryProposal(guildId, item, messages);
  }
  await checkpointMemory(guildId, channelId, messages);
}

export function isDiscordMessageEvent(event: PersistedEvent): event is DiscordEvent {
  return event.type === "message_create" || event.type === "message_update" ||
    event.type === "message_delete" || event.type === "reaction_add";
}
