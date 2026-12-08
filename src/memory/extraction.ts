import { learnPersonName } from "@/memory/identity/learning";
import { applyMemoryProposal } from "@/memory/agentStore";
import { client } from "@/client";
import { extractMemoryWithModel } from "@/memory/extractionModel";
import { learnSelfMemoryFromChannel } from "@/memory/self";
import { getChannelRuntime } from "@/database/stateStore";
import { completeLearningBatch, pendingLearningBatch, stageLearningMessages } from "./inbox";
import { scheduleLearning } from "./scheduling";
import type { DiscordEvent, PersistedEvent } from "@/conversation/eventTypes";

export async function extractMemoryFromChannel(guildId: string, channelId: string, sourceEventId: string,
  options: { abortSignal?: AbortSignal } = {}) {
  const scope = { guildId, channelId };
  const runtime = await getChannelRuntime(guildId, channelId);
  // Seed the inbox from existing runtime state when upgrading an older installation.
  await stageLearningMessages(scope, runtime.visibleMessages);
  const batch = await pendingLearningBatch(scope);
  if (!batch.dueAt) return;
  if (batch.dueAt.getTime() > Date.now()) { await scheduleLearning(scope); return; }
  const messages = batch.messages;
  const humans = messages.filter(message => !message.fromBot);
  const evidence = humans.length ? await extractMemoryWithModel(guildId, humans, {
    ...options, contextMessages: messages, channelId,
  }) : { names: [], memories: [] };
  if (evidence === null) throw new Error("Memory learning failed; the durable batch remains pending");
  for (const name of evidence.names) await learnPersonName(guildId, name, messages);
  for (const item of evidence.memories) {
    options.abortSignal?.throwIfAborted();
    await applyMemoryProposal(guildId, item, messages);
  }
  if (client.user && !await learnSelfMemoryFromChannel({
    ...scope, identity: client.user, sourceEventId, ...options, messages,
  })) throw new Error("Self-memory learning failed; the durable batch remains pending");
  await completeLearningBatch(scope, messages);
  await scheduleLearning(scope);
}

export function isDiscordMessageEvent(event: PersistedEvent): event is DiscordEvent {
  return event.type === "message_create" || event.type === "message_update" ||
    event.type === "message_delete" || event.type === "reaction_add";
}
