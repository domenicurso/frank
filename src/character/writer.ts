import { emitTrace, traceModelStep } from "@/diagnostics/trace";
import { stepCountIs, streamText, type TextStreamPart } from "ai";
import { characterTools, resolveCharacterReply } from "@/character/actions";
import { prepareCharacterContext } from "@/conversation/history/context";
import { FRANK_GENERATION_JOB_TIMEOUT_MS } from "@/runtime/limits";
import { frankDebug } from "@/runtime/debug";
import { summarizeBurstPlan, summarizeSnapshot } from "@/runtime/debugView";
import { FRANK_CHARACTER_MODEL, openrouter } from "@/runtime/modelProvider";
import { buildCharacterSystemPrompt } from "@/character/prompt";
import { textChunks } from "@/character/textChunks";
import type { ResponseSnapshot } from "@/character/types";

export async function createBurstPlanStream(snapshot: ResponseSnapshot, maxBurstMessages: number,
  options: { abortSignal?: AbortSignal; initiativeReason?: string } = {}) {
  if (!process.env.OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY missing");
  const abortSignal = options.abortSignal ?? AbortSignal.timeout(FRANK_GENERATION_JOB_TIMEOUT_MS);
  const messages = await prepareCharacterContext(snapshot, abortSignal);
  const trace = { guildId: snapshot.guildId, channelId: snapshot.channelId, phase: "writer", turnId: snapshot.id, targetMessageId: snapshot.anchorMessageId };
  if (options.initiativeReason) messages.push({ role: "user", content:
    `You are initiating a follow-up rather than replying to the last message. Address this grounded reason briefly, or stay quiet if it no longer warrants a message. Do not add mentions. Follow-up context: ${options.initiativeReason}` });
  frankDebug("character", "stream.input", {
    model: FRANK_CHARACTER_MODEL, snapshot: summarizeSnapshot(snapshot),
    messages: messages.map((message) => ({ role: message.role,
      content: typeof message.content === "string" ? message.content : message.content.map((part) =>
        part.type === "text" ? part : { type: part.type }),
    })),
  });
  emitTrace(trace, { kind: "input", label: "Model context", data: { model: FRANK_CHARACTER_MODEL, system: buildCharacterSystemPrompt(),
    messages: messages.map(message => ({ ...message, content: typeof message.content === "string" ? message.content :
      message.content.map(part => part.type === "text" ? part : { type: part.type }) })) } });
  const result = streamText({
    model: openrouter(FRANK_CHARACTER_MODEL, {
      extraBody: { reasoning: FRANK_CHARACTER_MODEL.startsWith("deepseek/deepseek-v4.1-flash")
        ? { enabled: false } : { effort: "low" } },
    }),
    onStepFinish: step => traceModelStep(trace, step),
    onError: ({ error }) => emitTrace(trace, { kind: "error", label: "Model error", data: error }),
    maxRetries: 0, maxOutputTokens: 4096, temperature: 0.8, abortSignal,
    system: buildCharacterSystemPrompt(), messages, stopWhen: stepCountIs(2),
    tools: characterTools(snapshot),
    headers: { "x-session-id": `frank:${snapshot.guildId}:${snapshot.channelId}` },
  });
  const finalPlan = Promise.all([result.text, result.toolCalls]).then(([text, calls]) => {
    const plan = resolveCharacterReply({ text, calls, snapshot, maxMessages: maxBurstMessages });
    frankDebug("character", "stream.output", { finalPlan: summarizeBurstPlan(plan) });
    emitTrace(trace, { kind: "decision", label: "Delivery plan", data: plan });
    return plan;
  });
  return { finalPlan, partialObjectStream: partialPlans(result.fullStream) };
}

async function* partialPlans(stream: AsyncIterable<TextStreamPart<ReturnType<typeof characterTools>>>) {
  let text = "";
  let recalling = false;
  // Error parts finish the iterator; finalPlan owns the rejection after delivery consumes partials.
  for await (const part of stream) {
    if (part.type === "start-step") { text = ""; recalling = false; }
    if (part.type === "text-delta") text += part.text;
    if (part.type === "tool-call" && (part.toolName === "recall_memory" || part.toolName === "recall_conversation")) recalling = true;
    // A retrieval step can contain narration before its tool call; only its answer belongs in chat.
    if (part.type === "finish-step" && !recalling) {
      yield { action: "respond", chunks: textChunks(text), reactionEmoji: null, gifId: null };
    }
  }
}
