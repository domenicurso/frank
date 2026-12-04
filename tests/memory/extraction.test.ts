import { afterEach, expect, spyOn, test } from "bun:test";
import { client } from "@/client";
import * as selfMemory from "@/memory/self";
import * as processors from "@/memory/extractionModel";
import * as checkpoint from "@/memory/checkpoint";
import { conversationRuntime, conversationSnapshot } from "@tests/fixtures/conversation";
import * as store from "@/database/stateStore";
import { extractMemoryFromChannel } from "@/memory/extraction";

const previousUser = client.user;
afterEach(() => {
  Object.assign(client, { user: previousUser });
  spyOn(selfMemory, "learnSelfMemoryFromChannel").mockRestore();
  spyOn(processors, "extractMemoryWithModel").mockRestore();
  spyOn(store, "getChannelRuntime").mockRestore();
  spyOn(checkpoint, "unseenMemoryMessages").mockRestore();
});

test("background refresh learns Frank's memory even when there are no human memories to add", async () => {
  const identity = { id: "frank", displayName: "Frank" };
  Object.assign(client, { user: identity });
  const learn = spyOn(selfMemory, "learnSelfMemoryFromChannel").mockResolvedValue(undefined);
  spyOn(store, "getChannelRuntime").mockResolvedValue(conversationRuntime(conversationSnapshot()));
  spyOn(checkpoint, "unseenMemoryMessages").mockResolvedValue([]);
  spyOn(processors, "extractMemoryWithModel").mockResolvedValue({ memories: [], names: [] });
  await extractMemoryFromChannel("guild", "channel", "event");
  expect(learn).toHaveBeenCalledWith({ guildId: "guild", channelId: "channel", sourceEventId: "event", identity });
});
