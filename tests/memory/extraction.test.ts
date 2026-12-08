import { afterEach, expect, spyOn, test } from "bun:test";
import { client } from "@/client";
import * as selfMemory from "@/memory/self";
import * as processors from "@/memory/extractionModel";
import * as inbox from "@/memory/inbox";
import * as scheduling from "@/memory/scheduling";
import { conversationMessage, conversationRuntime, conversationSnapshot } from "@tests/fixtures/conversation";
import * as store from "@/database/stateStore";
import { extractMemoryFromChannel } from "@/memory/extraction";

const previousUser = client.user;
afterEach(() => {
  Object.assign(client, { user: previousUser });
  spyOn(selfMemory, "learnSelfMemoryFromChannel").mockRestore();
  spyOn(processors, "extractMemoryWithModel").mockRestore();
  spyOn(store, "getChannelRuntime").mockRestore();
  spyOn(inbox, "stageLearningMessages").mockRestore();
  spyOn(inbox, "pendingLearningBatch").mockRestore();
  spyOn(inbox, "completeLearningBatch").mockRestore();
  spyOn(scheduling, "scheduleLearning").mockRestore();
});

function learningBatch() {
  Object.assign(client, { user: { id: "frank", displayName: "Frank" } });
  spyOn(store, "getChannelRuntime").mockResolvedValue(conversationRuntime(conversationSnapshot()));
  spyOn(inbox, "stageLearningMessages").mockResolvedValue(undefined);
  const messages = [conversationMessage(), conversationMessage({ id: "own", fromBot: true, authorId: "frank" })];
  const pending = spyOn(inbox, "pendingLearningBatch").mockResolvedValue({ messages, dueAt: new Date(0) });
  const complete = spyOn(inbox, "completeLearningBatch").mockResolvedValue(undefined);
  const schedule = spyOn(scheduling, "scheduleLearning").mockResolvedValue(undefined);
  const human = spyOn(processors, "extractMemoryWithModel").mockResolvedValue({ memories: [], names: [] });
  const self = spyOn(selfMemory, "learnSelfMemoryFromChannel").mockResolvedValue(true);
  return { messages, pending, complete, schedule, human, self };
}

test("human and self-memory learn together from the durable batch and checkpoint only after both succeed", async () => {
  const batch = learningBatch();
  await extractMemoryFromChannel("guild", "channel", "event");
  expect(batch.human.mock.calls[0]?.[1]).toEqual(batch.messages.filter(message => !message.fromBot));
  expect(batch.self).toHaveBeenCalledWith({ guildId: "guild", channelId: "channel", sourceEventId: "event",
    identity: client.user, messages: batch.messages });
  expect(batch.complete).toHaveBeenCalledWith({ guildId: "guild", channelId: "channel" }, batch.messages);
  expect(batch.schedule).toHaveBeenCalledTimes(1);
});

test("a small batch schedules its deadline without making model calls", async () => {
  const batch = learningBatch();
  batch.pending.mockResolvedValue({ messages: batch.messages, dueAt: new Date(Date.now() + 300_000) });
  await extractMemoryFromChannel("guild", "channel", "event");
  expect(batch.human).not.toHaveBeenCalled();
  expect(batch.self).not.toHaveBeenCalled();
  expect(batch.complete).not.toHaveBeenCalled();
  expect(batch.schedule).toHaveBeenCalledTimes(1);
});

test("self-only batches skip human extraction", async () => {
  const batch = learningBatch();
  batch.pending.mockResolvedValue({ messages: batch.messages.filter(message => message.fromBot), dueAt: new Date(0) });
  await extractMemoryFromChannel("guild", "channel", "event");
  expect(batch.human).not.toHaveBeenCalled();
  expect(batch.self).toHaveBeenCalledTimes(1);
  expect(batch.complete).toHaveBeenCalledTimes(1);
});

test("failed learning leaves the durable checkpoint untouched for a lease retry", async () => {
  const batch = learningBatch();
  batch.human.mockResolvedValue(null);
  await expect(extractMemoryFromChannel("guild", "channel", "event")).rejects.toThrow("durable batch remains pending");
  expect(batch.complete).not.toHaveBeenCalled();
  batch.human.mockResolvedValue({ names: [], memories: [] });
  batch.self.mockResolvedValue(false);
  await expect(extractMemoryFromChannel("guild", "channel", "event")).rejects.toThrow("durable batch remains pending");
  expect(batch.complete).not.toHaveBeenCalled();
});

test("an empty durable inbox never backfills old runtime history into paid learning", async () => {
  const batch = learningBatch();
  batch.pending.mockResolvedValue({ messages: [], dueAt: null });
  await extractMemoryFromChannel("guild", "channel", "legacy-event");
  expect(store.getChannelRuntime).not.toHaveBeenCalled();
  expect(inbox.stageLearningMessages).not.toHaveBeenCalled();
  expect(batch.human).not.toHaveBeenCalled();
  expect(batch.self).not.toHaveBeenCalled();
});
