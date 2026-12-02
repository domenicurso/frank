import { z } from "zod";
import { FRANK_MAX_BURST_MESSAGES } from "@/runtime/limits";
import { validateBurstPlan } from "@/character/burst";
import { availableSharedGifs, removeGeneratedGifLinks } from "@/media/sharedGifs";
import type { BurstPlan, ResponseSnapshot } from "@/character/types";

export const deliveryPlanSchema = z.object({
  action: z.enum(["respond", "react", "ignore"]),
  chunks: z.array(z.object({ text: z.string() })).max(FRANK_MAX_BURST_MESSAGES),
  reactionEmoji: z.string().max(24).nullable(),
  gifId: z.string().nullable(),
});
export type DeliveryPlan = BurstPlan & { action?: "respond" | "react" | "ignore" };

export function resolveDeliveryPlan(options: {
  value: z.infer<typeof deliveryPlanSchema>;
  snapshot: ResponseSnapshot;
  maxMessages: number;
}): DeliveryPlan {
  const { value } = options;
  if (value.action === "ignore") return { action: "ignore", chunks: [], reactionEmoji: null };
  if (value.action === "react") return { action: "react", chunks: [], reactionEmoji: value.reactionEmoji };
  const plan = validateBurstPlan({ ...value, chunks: value.chunks.map(({ text }) =>
    ({ text: sanitizeChatText(text) })) }, options.maxMessages);
  const gif = availableSharedGifs(options.snapshot).find((candidate) => candidate.id === value.gifId);
  if (gif && plan.chunks.length < options.maxMessages) plan.chunks.push({ text: gif.url });
  return { ...plan, action: "respond" };
}

export function partialDeliveryPlan(value: unknown, maxMessages: number): DeliveryPlan {
  const partial = deliveryPlanSchema.partial().safeParse(value);
  if (!partial.success || partial.data.action !== "respond") return { chunks: [] };
  return validateBurstPlan({ chunks: (partial.data.chunks ?? []).map(({ text }) =>
    ({ text: sanitizeChatText(text) })), reactionEmoji: null }, maxMessages);
}

function sanitizeChatText(text: string): string {
  // Standalone italic blocks are acted-out narration, not Discord dialogue.
  // Inline emphasis, bold text, and fenced code remain part of the message.
  return removeGeneratedGifLinks(text).split(/(```[\s\S]*?```)/g)
    .map((part) => part.startsWith("```") ? part : part
      .replace(/^\s*(?:\*(?!\*)[^*]+\*|_(?!_)[^_]+_)\s*$/gm, ""))
    .join("").replace(/\n{3,}/g, "\n\n").trim();
}
