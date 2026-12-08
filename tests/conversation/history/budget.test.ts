import { expect, test } from "bun:test";
import { boundedRecent, compactionBatch, messageTokens, protectedMessages, HISTORY_COMPACTION_BATCH } from "@/conversation/history/budget";
import { conversationMessage } from "@tests/fixtures/conversation";

function transcript() {
  return Array.from({ length: 900 }, (_, index) => conversationMessage({ id: String(index).padStart(4, "0"),
    content: `message ${index} ${"word ".repeat(130)}`, createdAt: new Date(1700000000000 + index * 1000).toISOString() }));
}

test("compaction retains a recent token budget and preserves pending messages with their reply ancestors", () => {
  const messages = transcript();
  messages[5] = conversationMessage({ ...messages[5], id: "0005", replyToMessageId: "0002" });
  const ids = protectedMessages(messages, ["0005"]);
  const batch = compactionBatch(messages, ids);
  expect(ids.has("0002")).toBe(true);
  expect(batch.messages.some(message => message.id === "0005" || message.id === "0002")).toBe(false);
  expect(batch.retainedIds).toEqual(["0002", "0005"]);
  expect(batch.messages.reduce((sum, message) => sum + messageTokens(message), 0)).toBeLessThanOrEqual(HISTORY_COMPACTION_BATCH);
  expect(batch.messages.reduce((sum, message) => sum + messageTokens(message), 0)).toBeGreaterThan(140_000);
  expect(batch.through?.id).not.toBe(messages.at(-1)?.id);
});

test("failure fallback preserves pending exchanges, stays within budget, and refuses an oversized pending set", () => {
  const messages = transcript();
  const selected = boundedRecent(messages, new Set(["0000", "0001"]), 2000);
  expect(selected.slice(0, 2).map(message => message.id)).toEqual(["0000", "0001"]);
  expect(selected.map(message => message.id)).toContain("0899");
  expect(selected.reduce((sum, message) => sum + messageTokens(message), 0)).toBeLessThanOrEqual(2000);
  expect(() => boundedRecent(messages, new Set(messages.map(message => message.id)), 2000)).toThrow("remains archived");
});
