import { emitTrace } from "@/diagnostics/trace";
import type { TraceContext } from "@/diagnostics/traceFormat";
import { generateObject } from "ai";
import { z } from "zod";
import { FRANK_MEMORY_EXTRACTION_TIMEOUT_MS } from "@/runtime/limits";
import { FRANK_PROCESSOR_MODEL, openrouter } from "@/runtime/modelProvider";
import { logError } from "@/log";
import { selfMemoryItemSchema, type SelfMemoryItem } from "@/memory/selfEvidence";
import type { MemoryEvidence } from "@/memory/types";
import type { VisibleMessage } from "@/conversation/contextTypes";

export async function extractSelfMemory(options: {
  messages: VisibleMessage[]; existing: MemoryEvidence[]; botId: string; abortSignal?: AbortSignal; trace?: TraceContext;
}): Promise<SelfMemoryItem[] | null> {
  if (!process.env.OPENROUTER_API_KEY || !options.messages.some((message) => message.authorId === options.botId && message.fromBot)) return [];
  const ownIds = new Set(options.messages.filter((message) => message.fromBot && message.authorId === options.botId).map((message) => message.id));
  const schema = z.object({ items: z.array(selfMemoryItemSchema.extend({ sourceMessageIds:
    z.array(z.string().refine((id) => ownIds.has(id), "Must cite a message actually sent by Frank")).min(1).max(4),
  })).max(6) });
  try {
    const { object } = await generateObject({ model: openrouter(FRANK_PROCESSOR_MODEL), schema, temperature: 0.1, maxRetries: 0, maxOutputTokens: 1200,
      abortSignal: options.abortSignal ? AbortSignal.any([options.abortSignal, AbortSignal.timeout(FRANK_MEMORY_EXTRACTION_TIMEOUT_MS)]) :
        AbortSignal.timeout(FRANK_MEMORY_EXTRACTION_TIMEOUT_MS),
      system: `Remember Frank's own durable opinions, tastes, commitments, relationships, and established ongoing bits.
Use only statements actually sent by Frank. Other people's claims about Frank are context, not his beliefs.
Return no items for filler, stock comebacks, hypothetical claims, temporary moods, or a one-off joke.
Do not turn banter into a permanent grudge or a fabricated human biography.
Keep a stance unless Frank explicitly changes his mind; an update should retain the stable topic key and explain the new stance or reason.
Use existing keys for the same topic. Preserve pinned memories and respect suppressed memories.
Each item must cite Frank's message ids. Prefer a few useful memories over a transcript summary.`,
      prompt: `Existing self-memory:\n${JSON.stringify(options.existing.map(({ key, category, content, pinned, suppressed }) => ({ key, category, content, pinned, suppressed })))}\n\nConversation:\n${options.messages.map((message) =>
        JSON.stringify({ id: message.id, author: message.fromBot && message.authorId === options.botId ? "Frank" : message.authorName,
          at: message.createdAt, text: message.content })).join("\n")}`,
    });
    emitTrace(options.trace, { kind: "output", label: "Self-memory result", data: object });
    return object.items;
  } catch (error) {
    if (options.abortSignal?.aborted) throw error;
    emitTrace(options.trace, { kind: "error", label: "Self-memory failed", data: error });
    logError("memory", "Frank self-memory extraction failed", error);
    return null;
  }
}
