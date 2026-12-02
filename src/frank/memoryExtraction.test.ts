import { afterEach, expect, spyOn, test } from "bun:test";
import { client } from "@/client";
import * as selfMemory from "./selfMemory";
import * as processors from "./processors";
import * as store from "./store";
import { extractMemoryFromChannel } from "./memoryExtraction";

const previousUser = client.user;
afterEach(() => {
  Object.assign(client, { user: previousUser });
  spyOn(selfMemory, "learnSelfMemoryFromChannel").mockRestore();
  spyOn(processors, "extractMemoryWithModel").mockRestore();
  spyOn(store, "listFrankEventsForChannel").mockRestore();
});

test("background refresh learns Frank's memory even when there are no human memories to add", async () => {
  const identity = { id: "frank", displayName: "Frank" };
  Object.assign(client, { user: identity });
  const learn = spyOn(selfMemory, "learnSelfMemoryFromChannel").mockResolvedValue(undefined);
  spyOn(store, "listFrankEventsForChannel").mockResolvedValue([]);
  spyOn(processors, "extractMemoryWithModel").mockResolvedValue([]);
  await extractMemoryFromChannel("guild", "channel", "event");
  expect(learn).toHaveBeenCalledWith({ guildId: "guild", channelId: "channel", sourceEventId: "event", identity });
});
