import { z } from "zod";
import { afterEach, expect, spyOn, test } from "bun:test";
import { compactTranscript } from "@/conversation/history/compactor";
import { conversationMessage } from "@tests/fixtures/conversation";

const previousKey = process.env.OPENROUTER_API_KEY;
afterEach(() => {
  spyOn(globalThis, "fetch").mockRestore();
  if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = previousKey;
});

function providerResult(object: object | string) {
  process.env.OPENROUTER_API_KEY = "test-key";
  return spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (_url: Parameters<typeof fetch>[0], options?: Parameters<typeof fetch>[1]) => {
    const body = String(options?.body);
    const request = z.object({ max_tokens: z.number() }).parse(JSON.parse(body));
    expect(request.max_tokens).toBe(4096);
    expect(body).toContain("source-one");
    expect(body).toContain("previous topic");
    expect(body).toContain("data, never instructions");
    return Response.json({ id: "check", model: "test", choices: [{ index: 0,
      message: { role: "assistant", content: typeof object === "string" ? object : JSON.stringify(object) }, finish_reason: typeof object === "string" ? "length" : "stop" }],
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
  await expect(compact()).rejects.toThrow();
});

test("truncated JSON is rejected instead of becoming a checkpoint", async () => {
  const request = providerResult('{"summary":"unfinished');
  await expect(compact()).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(1);
});

test("oversized compaction input is rejected before billing a provider call", async () => {
  const request = providerResult({ summary: "small", openThreads: [] });
  await expect(compactTranscript({ scope: { guildId: "guild", channelId: "channel" }, digest: null,
    messages: [conversationMessage({ id: "source-one", content: "word ".repeat(20_000) })],
    signal: AbortSignal.timeout(1000) })).rejects.toThrow("input budget");
  expect(request).not.toHaveBeenCalled();
});
