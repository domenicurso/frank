import { randomUUID } from "node:crypto";
import { Op } from "sequelize";
import { FrankQueueItemRecord } from "@/scheduling/store";
import { hasLearningConversation, pendingLearningBatch, stageLearningMessages } from "./inbox";
import type { ChannelScope } from "@/conversation/history/model";
import type { VisibleMessage } from "@/conversation/contextTypes";

export async function scheduleLearning(scope: ChannelScope) {
  // Archiving a quiet channel must not activate paid learning before Frank participates.
  if (!await hasLearningConversation(scope)) return;
  const batch = await pendingLearningBatch(scope);
  if (!batch.dueAt) return;
  const dedupeKey = `learning:${scope.guildId}:${scope.channelId}`;
  // Never mutate a leased job: its completion must not consume a new wakeup.
  const existing = await FrankQueueItemRecord.findOne({ where: { dedupeKey, state: "pending" } });
  if (existing) {
    await FrankQueueItemRecord.update({ availableAt: batch.dueAt }, { where: {
      id: existing.id, state: "pending", availableAt: { [Op.gt]: batch.dueAt },
    } });
    return;
  }
  await FrankQueueItemRecord.create({ id: randomUUID(), queueName: "memory_refresh", ...scope, dedupeKey,
    state: "pending", availableAt: batch.dueAt, attempts: 0,
    payload: JSON.stringify({ ...scope, sourceEventId: batch.messages[0]?.id ?? "learning" }) });
}

export async function enqueueLearningMessages(scope: ChannelScope, messages: VisibleMessage[]) {
  await stageLearningMessages(scope, messages);
  await scheduleLearning(scope);
}
