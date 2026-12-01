import { streamText } from "ai";
import { characterTools, resolveCharacterReply } from "@/frank/characterActions";
import { buildCharacterConversation } from "@/frank/characterConversation";
import { FRANK_CHARACTER_TIMEOUT_MS } from "@/frank/constants";
import { frankDebug } from "@/frank/debug";
import { summarizeBurstPlan, summarizeSnapshot } from "@/frank/debugView";
import { FRANK_CHARACTER_MODEL, openrouter } from "@/frank/models";
import { buildCharacterSystemPrompt } from "@/frank/prompt";
import { availableSharedGifs } from "@/frank/sharedGifs";
import { textChunks } from "@/frank/textChunks";
import type { ResponseSnapshot } from "@/frank/types";

export async function createBurstPlanStream(snapshot: ResponseSnapshot, maxBurstMessages: number,
  options: { abortSignal?: AbortSignal } = {}) {
  if (!process.env.OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY missing");
  const abortSignal = options.abortSignal ?? AbortSignal.timeout(FRANK_CHARACTER_TIMEOUT_MS);
  const messages = await buildCharacterConversation(snapshot, abortSignal);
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
