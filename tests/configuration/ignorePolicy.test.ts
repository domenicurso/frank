import { afterEach, expect, spyOn, test } from "bun:test";
import * as ignores from "@/configuration/ignores";
import { assertUserNotIgnored, isIgnoredSnapshot } from "@/configuration/ignorePolicy";
import { conversationSnapshot } from "@tests/fixtures/conversation";

afterEach(() => { spyOn(ignores, "isUserIgnored").mockRestore(); });

test("an ignore applied during generation blocks the final delivery check", async () => {
  const lookup = spyOn(ignores, "isUserIgnored").mockResolvedValue(false);
  const snapshot = { ...conversationSnapshot(), focusAuthorId: "dom" };
  await expect(assertUserNotIgnored(snapshot)).resolves.toBeUndefined();
  lookup.mockResolvedValue(true);
  await expect(assertUserNotIgnored(snapshot)).rejects.toThrow("channel_shift");
  expect(lookup).toHaveBeenLastCalledWith("guild", "dom");
});

test("reaction-only triggers check their actor when there is no focus author", async () => {
  const lookup = spyOn(ignores, "isUserIgnored").mockResolvedValue(true);
  const snapshot = conversationSnapshot();
  snapshot.focusMessages = [];
  snapshot.focusEvents = [{ type: "reaction_add", messageId: "frank", userId: "reactor", userName: "reactor",
    userUsername: "reactor", emoji: "😂", createdAt: new Date().toISOString() }];
  expect(await isIgnoredSnapshot(snapshot)).toBe(true);
  expect(lookup).toHaveBeenCalledWith("guild", "reactor");
});
