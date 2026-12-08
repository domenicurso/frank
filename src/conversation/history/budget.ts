import { renderTranscriptMessage } from "@/conversation/transcript";
import type { VisibleMessage } from "@/conversation/contextTypes";

export const HISTORY_MAX_MESSAGES = 48;
export const HISTORY_INPUT_BUDGET = 12_000;
export const HISTORY_RECENT_BUDGET = 4_000;
export const HISTORY_DIGEST_BUDGET = 2_500;
// Drain old transcripts incrementally; compaction must not recreate a full-history request.
export const HISTORY_COMPACTION_BATCH = 12_000;
export const HISTORY_COMPACTION_INPUT_BUDGET = 16_000;

// OpenRouter has no local Gemini tokenizer. UTF-8 bytes provide an approximate text budget;
// actual input and cached-token counts remain available in the model usage trace.
export function estimatedTokens(text: string) { return Math.ceil(Buffer.byteLength(text, "utf8") / 3); }
export function messageTokens(message: VisibleMessage) {
  return estimatedTokens(renderTranscriptMessage(message, [message])) + 24;
}

export function protectedMessages(messages: VisibleMessage[], ids: Iterable<string>) {
  const protectedIds = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    for (const message of messages) {
      if (!protectedIds.has(message.id) || !message.replyToMessageId || protectedIds.has(message.replyToMessageId)) continue;
      protectedIds.add(message.replyToMessageId); changed = true;
    }
  }
  return protectedIds;
}

export function compactionBatch(messages: VisibleMessage[], protectedIds: Set<string>) {
  let tailTokens = 0;
  let boundary = messages.length;
  for (const message of [...messages].reverse()) {
    if (tailTokens >= HISTORY_RECENT_BUDGET) break;
    tailTokens += messageTokens(message); boundary--;
  }
  let batchTokens = 0;
  let end = 0;
  for (const message of messages.slice(0, boundary)) {
    const cost = protectedIds.has(message.id) ? 0 : messageTokens(message);
    if (batchTokens + cost > HISTORY_COMPACTION_BATCH) break;
    batchTokens += cost; end++;
  }
  const prefix = messages.slice(0, end);
  return { through: prefix.at(-1), messages: prefix.filter(message => !protectedIds.has(message.id)),
    retainedIds: prefix.filter(message => protectedIds.has(message.id)).map(message => message.id) };
}

export function boundedRecent(messages: VisibleMessage[], protectedIds: Set<string>, budget: number) {
  const selected = new Set(protectedIds);
  let used = messages.filter(message => selected.has(message.id)).reduce((sum, message) => sum + messageTokens(message), 0);
  if (used > budget) throw new RangeError("Pending conversation exceeds the input budget; the full transcript remains archived.");
  for (const message of [...messages].reverse()) {
    if (selected.has(message.id)) continue;
    const cost = messageTokens(message);
    if (used + cost > budget || selected.size >= HISTORY_MAX_MESSAGES) continue;
    selected.add(message.id); used += cost;
  }
  return messages.filter(message => selected.has(message.id));
}
