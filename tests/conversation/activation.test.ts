import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import * as ignores from "@/configuration/ignores";
import { z } from "zod";
import { assessSettledTurn, isAttentionCandidate } from "@/conversation/activation";
import { decideAssessedAttention, type AttentionAssessment } from "@/conversation/attentionAssessment";
import { conversationMessage, conversationRuntime as fixtureRuntime, conversationSettings as settings, conversationSnapshot } from "@tests/fixtures/conversation";

function conversationRuntime(snapshot: ReturnType<typeof conversationSnapshot>) {
  return { ...fixtureRuntime(snapshot), lastBotSentAt: new Date(Date.now() - 2 * 60_000).toISOString() };
}

beforeEach(() => { spyOn(ignores, "isUserIgnored").mockResolvedValue(false); });
afterEach(() => { spyOn(globalThis, "fetch").mockRestore(); spyOn(ignores, "isUserIgnored").mockRestore(); });

test("ignored users cannot bypass the ignore with a direct mention or reply", async () => {
  spyOn(ignores, "isUserIgnored").mockResolvedValue(true);
  const request = spyOn(globalThis, "fetch");
  for (const reason of ["direct_mention", "reply_to_bot"] as const) {
    const snapshot = conversationSnapshot();
    snapshot.attentionDecision.reason = reason;
    expect(await assessSettledTurn({ snapshot, runtime: conversationRuntime(snapshot), settings,
      signal: new AbortController().signal })).toBe("ignore");
  }
  expect(request).not.toHaveBeenCalled();
});

const followup: AttentionAssessment = { addressee: "frank", relation: "followup_to_frank", content: "substantive", invitation: "none" };

test("a two-minute follow-up reaches the live assessment and uses categorical answers", async () => {
  const snapshot = conversationSnapshot();
  const runtime = conversationRuntime(snapshot);
  expect(isAttentionCandidate(runtime, settings)).toBe(true);
  const request = spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (_url: Parameters<typeof fetch>[0], options?: Parameters<typeof fetch>[1]): Promise<Response> => {
    const body = z.object({ messages: z.array(z.object({ content: z.union([z.string(), z.array(z.object({ type: z.string(), text: z.string() }))]) })) }).parse(JSON.parse(String(options?.body)));
    expect(JSON.stringify(body)).toContain("youre so forced");
    expect(JSON.stringify(body)).toContain(snapshot.visibleMessages[0]?.createdAt);
    expect(JSON.stringify(body)).not.toContain("opportunismScore");
    return Response.json({ id: "test", model: "test", choices: [{ index: 0,
      message: { role: "assistant", content: JSON.stringify(followup) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } });
  }, { preconnect: globalThis.fetch.preconnect }));
  expect(await assessSettledTurn({ snapshot, runtime, settings, signal: new AbortController().signal })).toBe("respond");
  expect(request).toHaveBeenCalledTimes(1);
});

test("explicit replies bypass inference, including when the bot mention was suppressed", async () => {
  const snapshot = conversationSnapshot();
  snapshot.attentionDecision.reason = "reply_to_bot";
  const request = spyOn(globalThis, "fetch");
  expect(await assessSettledTurn({ snapshot, runtime: conversationRuntime(snapshot), settings,
    signal: new AbortController().signal })).toBe("respond");
  expect(request).not.toHaveBeenCalled();
});

test("direct follow-ups survive cooldown but acknowledgements and other people's exchanges stay quiet", () => {
  const decide = (assessment: AttentionAssessment) => decideAssessedAttention({ assessment, settings, coolingDown: true });
  expect(decide(followup)).toBe("respond");
  expect(decide({ ...followup, content: "acknowledgement" })).toBe("ignore");
  expect(decide({ ...followup, addressee: "another_person" })).toBe("ignore");
  expect(decide({ ...followup, content: "unfinished" })).toBe("wait");
});

test("room questions require opportunistic mode and obey cooldown", () => {
  const assessment: AttentionAssessment = { addressee: "whole_room", relation: "new_topic", content: "substantive", invitation: "question_to_room" };
  expect(decideAssessedAttention({ assessment, settings, coolingDown: false })).toBe("ignore");
  const opportunistic = { ...settings, attentionMode: "opportunistic" as const };
  expect(decideAssessedAttention({ assessment, settings: opportunistic, coolingDown: false })).toBe("respond");
  expect(decideAssessedAttention({ assessment, settings: opportunistic, coolingDown: true })).toBe("ignore");
});


test("attention infers the original addressee without seeing Frank statements sent afterward", async () => {
  const snapshot = conversationSnapshot();
  snapshot.visibleMessages.push(conversationMessage({ id: "later", fromBot: true, authorId: "bot",
    content: "this answer was sent afterward", createdAt: new Date(Date.parse(snapshot.createdAt) + 1000).toISOString() }));
  spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (_url: Parameters<typeof fetch>[0], options?: Parameters<typeof fetch>[1]) => {
    expect(String(options?.body)).toContain("youre so forced");
    expect(String(options?.body)).not.toContain("this answer was sent afterward");
    return Response.json({ id: "test", model: "test", choices: [{ index: 0,
      message: { role: "assistant", content: JSON.stringify(followup) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } });
  }, { preconnect: globalThis.fetch.preconnect }));
  expect(await assessSettledTurn({ snapshot, runtime: conversationRuntime(snapshot), settings,
    signal: new AbortController().signal })).toBe("respond");
});

test("ambient eligibility expires after three minutes while explicit mentions still respond", async () => {
  const snapshot = conversationSnapshot();
  const runtime = { ...conversationRuntime(snapshot), lastBotSentAt: new Date(Date.now() - 4 * 60_000).toISOString() };
  const request = spyOn(globalThis, "fetch");
  expect(isAttentionCandidate(runtime, settings)).toBe(false);
  expect(await assessSettledTurn({ snapshot, runtime, settings, signal: new AbortController().signal })).toBe("ignore");
  snapshot.attentionDecision.reason = "direct_mention";
  expect(await assessSettledTurn({ snapshot, runtime, settings, signal: new AbortController().signal })).toBe("respond");
  expect(request).not.toHaveBeenCalled();
});

test("acknowledgements and explicit human replies skip the ambient classifier", async () => {
  const request = spyOn(globalThis, "fetch");
  const snapshot = conversationSnapshot();
  const focus = snapshot.focusMessages?.[0];
  if (!focus) throw new Error("Fixture requires a focused message");
  focus.content = "lol";
  expect(await assessSettledTurn({ snapshot, runtime: conversationRuntime(snapshot), settings,
    signal: new AbortController().signal })).toBe("ignore");
  focus.content = "why would you say that?";
  focus.replyToMessageId = "other";
  snapshot.visibleMessages.unshift(conversationMessage({ id: "other", authorId: "sam" }));
  expect(await assessSettledTurn({ snapshot, runtime: conversationRuntime(snapshot), settings,
    signal: new AbortController().signal })).toBe("ignore");
  expect(request).not.toHaveBeenCalled();
});

test("classifier failures stay quiet and caller cancellation still propagates", async () => {
  spyOn(globalThis, "fetch").mockRejectedValue(new Error("provider unavailable"));
  const snapshot = conversationSnapshot();
  const options = { snapshot, runtime: conversationRuntime(snapshot), settings, signal: new AbortController().signal };
  expect(await assessSettledTurn(options)).toBe("ignore");
  const controller = new AbortController();
  controller.abort(new Error("cancelled"));
  await expect(assessSettledTurn({ ...options, signal: controller.signal })).rejects.toThrow();
});

test("the same speaker can answer Frank after eight minutes without opening ambient attention to other people", () => {
  const before = conversationMessage({ id: "summon", content: "frank", mentionsBot: true,
    createdAt: new Date(Date.now() - 9 * 60_000).toISOString() });
  const bot = conversationMessage({ id: "greeting", fromBot: true, authorId: "bot", content: "what's good",
    createdAt: new Date(Date.now() - 8 * 60_000).toISOString() });
  const answer = conversationMessage({ id: "answer", content: "nothing much" });
  const runtime = { ...conversationRuntime(conversationSnapshot()), lastBotSentAt: bot.createdAt,
    visibleMessages: [before, bot, answer] };
  expect(isAttentionCandidate(runtime, settings)).toBe(true);
  expect(isAttentionCandidate({ ...runtime, visibleMessages: [before, bot,
    conversationMessage({ authorId: "sam" }), answer] }, settings)).toBe(false);
  expect(isAttentionCandidate({ ...runtime, lastBotSentAt: new Date(Date.now() - 16 * 60_000).toISOString() }, settings)).toBe(false);
});
