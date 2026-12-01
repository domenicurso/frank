import { afterEach, expect, spyOn, test } from "bun:test";
import { z } from "zod";
import { assessSettledTurn, isAttentionCandidate } from "@/frank/activation";
import { decideAssessedAttention, type AttentionAssessment } from "@/frank/attentionAssessment";
import { conversationRuntime, conversationSettings as settings, conversationSnapshot } from "@/frank/conversationTestFixtures";

afterEach(() => { spyOn(globalThis, "fetch").mockRestore(); });

const followup: AttentionAssessment = { addressee: "frank", relation: "followup_to_frank", content: "substantive", invitation: "none" };

test("a five-minute follow-up reaches the live assessment and uses categorical answers", async () => {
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
