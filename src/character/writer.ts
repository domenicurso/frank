import { streamText } from "ai";
import { characterTools, resolveCharacterReply } from "@/character/actions";
import { buildCharacterConversation } from "@/character/conversation";
import { FRANK_CHARACTER_TIMEOUT_MS } from "@/runtime/limits";
import { frankDebug } from "@/runtime/debug";
import { summarizeBurstPlan, summarizeSnapshot } from "@/runtime/debugView";
import { FRANK_CHARACTER_MODEL, openrouter } from "@/runtime/modelProvider";
import { buildCharacterSystemPrompt } from "@/character/prompt";
import { availableSharedGifs } from "@/media/sharedGifs";
import { textChunks } from "@/character/textChunks";
import type { ResponseSnapshot } from "@/character/types";

export async function createBurstPlanStream(snapshot: ResponseSnapshot, maxBurstMessages: number,
  options: { abortSignal?: AbortSignal; initiativeReason?: string } = {}) {
  if (!process.env.OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY missing");
  const abortSignal = options.abortSignal ?? AbortSignal.timeout(FRANK_CHARACTER_TIMEOUT_MS);
  const messages = await buildCharacterConversation(snapshot, abortSignal);
  if (options.initiativeReason) messages.push({ role: "user", content:
    `You are initiating a follow-up rather than replying to the last message. Address this grounded reason briefly, or stay quiet if it no longer warrants a message. Do not add mentions. Follow-up context: ${options.initiativeReason}` });
  frankDebug("character", "stream.input", {
    model: FRANK_CHARACTER_MODEL, snapshot: summarizeSnapshot(snapshot),
    messages: messages.map((message) => ({ role: message.role,
      content: typeof message.content === "string" ? message.content : message.content.map((part) =>
        part.type === "text" ? part : { type: part.type }),
    })),
  });
  const result = streamText({
    model: openrouter(FRANK_CHARACTER_MODEL, {
      extraBody: { reasoning: FRANK_CHARACTER_MODEL.startsWith("deepseek/deepseek-v4.1-flash")
        ? { enabled: false } : { effort: "low" } },
    }),
    maxRetries: 0, maxOutputTokens: 2048, temperature: 0.8, abortSignal,
    system: buildCharacterSystemPrompt(), messages,
    tools: characterTools(snapshot),
    activeTools: availableSharedGifs(snapshot).length ? undefined : ["react", "stay_quiet"],
  });
  const finalPlan = Promise.all([result.text, result.toolCalls]).then(([text, calls]) => {
    const plan = resolveCharacterReply({ text, calls, snapshot, maxMessages: maxBurstMessages });
    frankDebug("character", "stream.output", { finalPlan: summarizeBurstPlan(plan) });
    return plan;
  });
  return { finalPlan, partialObjectStream: partialPlans(result.textStream) };
}

async function* partialPlans(stream: AsyncIterable<string>) {
  let text = "";
  for await (const delta of stream) {
    text += delta;
    yield { action: "respond", chunks: textChunks(text), reactionEmoji: null, gifId: null };
  }
}
