import { afterEach, expect, spyOn, test } from "bun:test";
import { FrankEventRecord, initializeFrankModels } from "@/database/stateStore";
import { retrieveArchivedGifs } from "@/media/library";
import { conversationSnapshot } from "@tests/fixtures/conversation";

initializeFrankModels();
afterEach(() => { spyOn(FrankEventRecord, "findAll").mockRestore(); });

test("retrieves older archived GIFs within the current guild and channel", async () => {
  const snapshot = conversationSnapshot();
  const record = FrankEventRecord.build({ payload: JSON.stringify({
    messageId: "old-gif", authorId: "friend", authorName: "friend", content: "https://klipy.com/gifs/speed-ishowspeed-73",
    createdAt: "2026-01-01T12:00:00Z", attachments: [],
  }) });
  const query = spyOn(FrankEventRecord, "findAll").mockResolvedValue([record]);
  const gifs = await retrieveArchivedGifs(snapshot);
  expect(gifs.map((gif) => gif.url)).toEqual(["https://klipy.com/gifs/speed-ishowspeed-73"]);
  for (const [options] of query.mock.calls) {
    expect(options?.where).toMatchObject({ guildId: snapshot.guildId, channelId: snapshot.channelId, eventType: "message_create" });
  }
});

test("malformed archived payloads cannot introduce GIF candidates", async () => {
  spyOn(FrankEventRecord, "findAll").mockResolvedValue([FrankEventRecord.build({ payload: "invalid json" })]);
  expect(await retrieveArchivedGifs(conversationSnapshot())).toEqual([]);
});
