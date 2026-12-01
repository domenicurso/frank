import { prepareVisualInput } from "@/frank/visualInput";
import { conversationMessages } from "@/frank/conversationContext";
import type { ModelMessage } from "ai";
import { streamObject } from "ai";

import { deliveryPlanSchema, resolveDeliveryPlan } from "@/frank/deliveryPlan";
import {
  FRANK_CHARACTER_TIMEOUT_MS,
} from "@/frank/constants";
import { frankDebug } from "@/frank/debug";
import { summarizeBurstPlan, summarizeSnapshot } from "@/frank/debugView";
import { humanizedUserToken } from "@/frank/messageContext";
import { FRANK_CHARACTER_MODEL, openrouter } from "@/frank/models";
import {
  buildCharacterSystemPrompt,
  buildCharacterUserPrompt,
} from "@/frank/prompt";
import type { ResponseSnapshot } from "@/frank/types";

const MAX_MEDIA_PARTS = 2;

function inferContentType(attachment: { name: string; contentType?: string }) {
  const explicit = attachment.contentType?.toLowerCase();
  if (explicit && explicit !== "unknown") {
    return explicit;
  }

  const lowerName = attachment.name.toLowerCase();
  if (lowerName.endsWith(".gif")) return "image/gif";
  if (lowerName.endsWith(".png")) return "image/png";
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (lowerName.endsWith(".webp")) return "image/webp";
  if (lowerName.endsWith(".avif")) return "image/avif";
  return "unknown";
}

function collectRecentVisualMedia(snapshot: ResponseSnapshot) {
  const focusIds = new Set((snapshot.focusMessages ?? []).map((message) => message.id));
  const replyIds = new Set((snapshot.focusMessages ?? []).map((message) => message.replyToMessageId));
  const messages = conversationMessages(snapshot).sort((a, b) =>
    Number(focusIds.has(a.id) || replyIds.has(a.id)) - Number(focusIds.has(b.id) || replyIds.has(b.id)));

  const media = messages
    .flatMap((message) =>
      (message.attachments ?? []).map((attachment) => {
        const contentType = inferContentType(attachment);
        return {
          authorToken: humanizedUserToken({
            username: message.authorUsername,
            displayName: message.authorName,
          }),
          content: message.content,
          name: attachment.name,
          url:
            typeof attachment.url === "string" && attachment.url.length > 0
              ? attachment.url
              : null,
          contentType,
        };
      }),
    )
    .filter((attachment) => attachment.url?.startsWith("http"))
    .filter((attachment) => attachment.contentType.startsWith("image/"))
    .slice(-MAX_MEDIA_PARTS);

  return media;
}

async function buildCharacterUserMessages(
  snapshot: ResponseSnapshot, signal: AbortSignal,
): Promise<ModelMessage[]> {
  const userPrompt = buildCharacterUserPrompt(snapshot);
  const media = collectRecentVisualMedia(snapshot);
  const userContent: Array<
    | { type: "text"; text: string }
    | { type: "image"; image: Uint8Array; mediaType: string }
  > = [{ type: "text", text: userPrompt }];
  const prepared = await Promise.all(media.map(async (attachment) => ({
    attachment, image: attachment.url ? await prepareVisualInput(attachment.url, signal) : null,
  })));
  for (const { attachment, image } of prepared) {
    userContent.push({ type: "text", text:
      `Visual from ${attachment.authorToken}: ${attachment.name}${attachment.content ? ` | message: ${attachment.content}` : ""}` });
    if (image) userContent.push({ type: "image", image, mediaType: "image/jpeg" });
    else userContent.push({ type: "text", text: "This visual could not be loaded. Its contents are unknown." });
  }

  return [{ role: "user", content: userContent }];
}

export async function createBurstPlanStream(
  snapshot: ResponseSnapshot,
  maxBurstMessages: number,
  options: {
    abortSignal?: AbortSignal;
  } = {},
) {
  if (!process.env.OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY missing");
  }

  const systemPrompt = buildCharacterSystemPrompt();
  const abortSignal = options.abortSignal ?? AbortSignal.timeout(FRANK_CHARACTER_TIMEOUT_MS);
  const messages = await buildCharacterUserMessages(snapshot, abortSignal);
  const userPrompt = buildCharacterUserPrompt(snapshot);

  frankDebug("character", "stream.input", {
    model: FRANK_CHARACTER_MODEL,
    maxBurstMessages,
    snapshot: summarizeSnapshot(snapshot),
    attachedVisualCount: collectRecentVisualMedia(snapshot).length,
    systemPromptLines: systemPrompt.split("\n"),
    userPromptLines: userPrompt.split("\n"),
  });

  const result = streamObject({
    model: openrouter(FRANK_CHARACTER_MODEL, {
      structuredOutputs: { strict: true },
    }),
    schema: deliveryPlanSchema,
    maxRetries: 0,
    temperature: 0.8,
    system: systemPrompt,
    abortSignal,
    messages,
    experimental_repairText: async ({ text, error: _error }) => {
      frankDebug("character", "repair.text", { text });
      return text;
    },
  });

  return Object.assign(result, {
    finalPlan: result.object.then((object) => {
      const plan = resolveDeliveryPlan({ value: object, snapshot, maxMessages: maxBurstMessages });
      frankDebug("character", "stream.output", {
        rawObject: summarizeBurstPlan(plan),
        finalPlan: summarizeBurstPlan(plan),
      });
      return plan;
    }),
  });
}
