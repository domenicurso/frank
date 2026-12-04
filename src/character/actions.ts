import { memoryRecallTool } from "@/memory/recallTool";
import { tool, type TypedToolCall } from "ai";
import { z } from "zod";
import { resolveDeliveryPlan } from "@/character/deliveryPlan";
import { renderSharedGifs } from "@/media/sharedGifs";
import { textChunks } from "@/character/textChunks";
import type { ResponseSnapshot } from "@/character/types";

export function characterTools(snapshot: ResponseSnapshot) {
  return {
    recall_memory: memoryRecallTool(snapshot.guildId),
    react: tool({ description: "React to the message with an emoji. You can react without speaking.",
      inputSchema: z.object({ emoji: z.string().min(1).max(24) }) }),
    send_gif: tool({ description: `Send a GIF by its saved id. Available GIFs:\n${renderSharedGifs(snapshot)}`,
      inputSchema: z.object({ gifId: z.string() }) }),
    stay_quiet: tool({ description: "Stay quiet when you have nothing to add or are asked to stop talking.",
      inputSchema: z.object({}) }),
  };
}

type CharacterToolCall = TypedToolCall<ReturnType<typeof characterTools>>;

export function resolveCharacterReply(options: {
  text: string; calls: CharacterToolCall[]; snapshot: ResponseSnapshot; maxMessages: number;
}) {
  let reactionEmoji: string | null = null;
  let gifId: string | null = null;
  for (const call of options.calls) {
    if (call.dynamic) continue;
    if (call.toolName === "stay_quiet") return resolveDeliveryPlan({ ...options,
      value: { action: "ignore", chunks: [], reactionEmoji: null, gifId: null } });
    if (call.toolName === "react") reactionEmoji = call.input.emoji;
    if (call.toolName === "send_gif") gifId = call.input.gifId;
  }
  const chunks = textChunks(options.text);
  const action = chunks.length || gifId ? "respond" : reactionEmoji ? "react" : "ignore";
  return resolveDeliveryPlan({ ...options, value: { action, chunks, reactionEmoji, gifId } });
}
