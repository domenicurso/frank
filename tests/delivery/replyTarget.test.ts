import { afterEach, expect, spyOn, test } from "bun:test";
import { replyAnchor, shouldSendAsReply } from "@/delivery/replyTarget";
import * as store from "@/database/stateStore";
import { conversationMessage, conversationRuntime, conversationSnapshot } from "@tests/fixtures/conversation";

afterEach(() => { spyOn(store, "getChannelRuntime").mockRestore(); });

test("a different person speaking after the anchor requires an explicit Discord reply", () => {
  const snapshot = conversationSnapshot();
  snapshot.visibleMessages.push(conversationMessage({ id: "other", authorId: "sam", content: "different question" }));
  expect(shouldSendAsReply(snapshot)).toBe(true);
});

test("someone arriving during generation cannot steal the reply target", async () => {
  const snapshot = conversationSnapshot();
  const runtime = conversationRuntime(snapshot);
  runtime.visibleMessages = [...snapshot.visibleMessages, conversationMessage({ id: "other", authorId: "sam" })];
  spyOn(store, "getChannelRuntime").mockResolvedValue(runtime);
  expect(await replyAnchor(snapshot)).toBe("human");
  expect(shouldSendAsReply(snapshot)).toBe(false);
});
