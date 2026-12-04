import * as history from "@/conversation/history/context";
import { buildCharacterConversation } from "@/character/conversation";
import * as memory from "@/memory/recall";
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { z } from "zod";
import { createBurstPlanStream } from "@/character/writer";
import { conversationSnapshot } from "@tests/fixtures/conversation";

const previousKey = process.env.OPENROUTER_API_KEY;
beforeEach(() => { spyOn(history, "prepareCharacterContext").mockImplementation(buildCharacterConversation); });
afterEach(() => {
  spyOn(globalThis, "fetch").mockRestore();
  spyOn(memory, "recallMemory").mockRestore();
  spyOn(history, "prepareCharacterContext").mockRestore();
  if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = previousKey;
});

const requestSchema = z.object({
  messages: z.array(z.object({ role: z.string(), content: z.unknown() })),
  tools: z.array(z.object({ function: z.object({ name: z.string() }) })),
  response_format: z.unknown().optional(), max_tokens: z.number(), temperature: z.number(),
});

function serveStream(delta: object, finishReason: string, inspect?: (body: z.infer<typeof requestSchema>) => void): void {
  spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (_url: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const body = requestSchema.parse(JSON.parse(String(init?.body)));
    expect(new Headers(init?.headers).get("x-session-id")).toBe("frank:guild:channel");
    inspect?.(body);
    expect(body.response_format).toBeUndefined();
    expect(body.max_tokens).toBe(2048);
    expect(body.temperature).toBe(0.8);
    expect(body.messages.some((message) => message.role === "assistant")).toBe(true);
    expect(body.tools.map((entry) => entry.function.name)).toEqual(["recall_memory", "recall_conversation", "react", "send_gif", "stay_quiet"]);
    expect(JSON.stringify(body.messages)).not.toContain("Return action, chunks");
    const event = (value: object) => `data: ${JSON.stringify({ id: "reply", model: "test", ...value })}\n\n`;
    return new Response(event({ choices: [{ index: 0, delta, finish_reason: null }] }) +
      event({ choices: [{ index: 0, delta: {}, finish_reason: finishReason }] }) + "data: [DONE]\n\n",
      { headers: { "Content-Type": "text/event-stream" } });
  }, { preconnect: globalThis.fetch.preconnect }));
}

test("production writer requests plain chat text and delivers it without a JSON plan", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  serveStream({ content: "public school with a tuition, got it" }, "stop");
  const stream = await createBurstPlanStream(conversationSnapshot(), 5);
  const partials = [];
  for await (const partial of stream.partialObjectStream) partials.push(partial);
  expect(partials.at(-1)?.chunks).toEqual([{ text: "public school with a tuition, got it" }]);
  expect((await stream.finalPlan).chunks).toEqual([{ text: "public school with a tuition, got it" }]);
});

test("a quiet action completes without producing an empty-text fallback message", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  serveStream({ tool_calls: [{ index: 0, id: "quiet", type: "function",
    function: { name: "stay_quiet", arguments: "{}" } }] }, "tool_calls");
  const stream = await createBurstPlanStream(conversationSnapshot(), 5);
  for await (const _partial of stream.partialObjectStream) { /* Consume the transport stream. */ }
  expect(await stream.finalPlan).toEqual({ action: "ignore", chunks: [], reactionEmoji: null });
});

test("casual punctuation stays sparse while deliberate pauses remain intact", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  serveStream({ content: "probably me shutting up honestly\n\neither that or another celtics ring\n\nwait, you actually did that" }, "stop");
  const stream = await createBurstPlanStream(conversationSnapshot(), 5);
  for await (const _partial of stream.partialObjectStream) { /* Consume the transport stream. */ }
  expect((await stream.finalPlan).chunks).toEqual([
    { text: "probably me shutting up honestly" }, { text: "either that or another celtics ring" },
    { text: "wait, you actually did that" },
  ]);
});

test("a scheduled turn follows its concrete reason rather than answering the old last message", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  serveStream({ content: "did that download finish" }, "stop", (body) => {
    const last = body.messages.at(-1);
    expect(last?.role).toBe("user");
    expect(last?.content).toContain("initiating a follow-up rather than replying");
    expect(last?.content).toContain("check the download");
    expect(last?.content).toContain("stay quiet");
  });
  const stream = await createBurstPlanStream(conversationSnapshot(), 5, { initiativeReason: "check the download" });
  expect((await stream.finalPlan).chunks).toEqual([{ text: "did that download finish" }]);
});

test("short reactions and questions remain separate Discord chunks", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  serveStream({ content: "rip\n\ngood luck with that\n\nwhats the class" }, "stop");
  const stream = await createBurstPlanStream(conversationSnapshot(), 5);
  expect((await stream.finalPlan).chunks).toEqual([
    { text: "rip" }, { text: "good luck with that" }, { text: "whats the class" },
  ]);
});


test("the writer can search saved evidence and answer from its tool result in a bounded second step", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  const recall = spyOn(memory, "recallMemory").mockResolvedValue([{ personId: "dom", names: "dom", category: "projects",
    content: "Building a chess engine", observedAt: "2026-01-01T12:00:00Z", source: "old-message", pinned: false }]);
  let calls = 0;
  spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (_url: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const body = requestSchema.parse(JSON.parse(String(init?.body)));
    calls++;
    if (calls === 2) expect(JSON.stringify(body.messages)).toContain("Building a chess engine");
    const delta = calls === 1 ? { content: "let me check my memory first", tool_calls: [{ index: 0, id: "recall", type: "function",
      function: { name: "recall_memory", arguments: JSON.stringify({ query: "chess", personId: "dom" }) } }] } :
      { content: "the chess engine" };
    const event = (value: object) => `data: ${JSON.stringify({ id: "reply", model: "test", ...value })}\n\n`;
    return new Response(event({ choices: [{ index: 0, delta, finish_reason: null }] }) +
      event({ choices: [{ index: 0, delta: {}, finish_reason: calls === 1 ? "tool_calls" : "stop" }] }) + "data: [DONE]\n\n",
      { headers: { "Content-Type": "text/event-stream" } });
  }, { preconnect: globalThis.fetch.preconnect }));
  const stream = await createBurstPlanStream(conversationSnapshot(), 5);
  const partials = [];
  for await (const partial of stream.partialObjectStream) partials.push(partial);
  expect((await stream.finalPlan).chunks).toEqual([{ text: "the chess engine" }]);
  expect(partials.at(-1)?.chunks).toEqual([{ text: "the chess engine" }]);
  expect(JSON.stringify(partials)).not.toContain("let me check my memory first");
  expect(recall).toHaveBeenCalledWith("guild", { query: "chess", personId: "dom" });
  expect(calls).toBe(2);
});


test("a provider rejection finishes partial consumption and surfaces through the owned final plan", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  spyOn(globalThis, "fetch").mockImplementation(Object.assign(async () => Response.json({
    error: { message: "Key limit exceeded", code: 403 } }, { status: 403 }), { preconnect: globalThis.fetch.preconnect }));
  const stream = await createBurstPlanStream(conversationSnapshot(), 5);
  const failure = stream.finalPlan.then(() => null, error => error);
  const partials = [];
  for await (const partial of stream.partialObjectStream) partials.push(partial);
  expect(await failure).toBeInstanceOf(Error);
  expect(partials.flatMap(partial => partial.chunks)).toHaveLength(0);
});
