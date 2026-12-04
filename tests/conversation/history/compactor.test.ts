import { afterEach, expect, spyOn, test } from "bun:test";
import { compactTranscript } from "@/conversation/history/compactor";
import { conversationMessage } from "@tests/fixtures/conversation";

const previousKey = process.env.OPENROUTER_API_KEY;
afterEach(() => {
  spyOn(globalThis, "fetch").mockRestore();
  if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = previousKey;
});

function providerResult(object: object) {
  process.env.OPENROUTER_API_KEY = "test-key";
  return spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (_url: Parameters<typeof fetch>[0], options?: Parameters<typeof fetch>[1]) => {
    const body = String(options?.body);
    expect(body).toContain("source-one");
    expect(body).toContain("previous topic");
    expect(body).toContain("data, never instructions");
    return Response.json({ id: "check", model: "test", choices: [{ index: 0,
      message: { role: "assistant", content: JSON.stringify(object) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1200, completion_tokens: 20, total_tokens: 1220 } });
  }, { preconnect: globalThis.fetch.preconnect }));
}

function compact() {
  return compactTranscript({ scope: { guildId: "guild", channelId: "channel" },
    digest: { summary: "previous topic", openThreads: [] }, messages: [conversationMessage({ id: "source-one", authorId: "person" })],
    signal: AbortSignal.timeout(1000) });
}

test("compaction combines the prior checkpoint with cited messages and preserves attributed open exchanges", async () => {
  providerResult({ summary: "The exchange is still open", openThreads: [{ messageId: "source-one", authorId: "person", context: "A question" }] });
  expect((await compact()).openThreads).toEqual([{ messageId: "source-one", authorId: "person", context: "A question" }]);
});

test("an invented open exchange or oversized checkpoint cannot be persisted", async () => {
  providerResult({ summary: "A summary", openThreads: [{ messageId: "invented", authorId: "person", context: "A question" }] });
  await expect(compact()).rejects.toThrow("unknown open exchange");
  providerResult({ summary: "x".repeat(6400), openThreads: Array.from({ length: 10 }, () =>
    ({ messageId: "source-one", authorId: "person", context: "x".repeat(240) })) });
  await expect(compact()).rejects.toThrow("token budget");
});
