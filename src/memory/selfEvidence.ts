import { z } from "zod";
import type { MemoryEvidence } from "@/memory/types";
import type { VisibleMessage } from "@/conversation/contextTypes";

export const selfMemoryItemSchema = z.object({
  key: z.string().min(1).max(64),
  category: z.enum(["preferences", "relationships", "goals", "recent_arc"]),
  content: z.string().min(1).max(220),
  sourceMessageIds: z.array(z.string()).min(1).max(4),
});
export type SelfMemoryItem = z.infer<typeof selfMemoryItemSchema>;

export function selfMemoryCandidate(item: SelfMemoryItem, options: {
  messages: VisibleMessage[]; existing: MemoryEvidence[]; guildId: string; botId: string; sourceEventId: string | null;
}): Omit<MemoryEvidence, "id"> | null {
  const sources = item.sourceMessageIds.map((id) => options.messages.find((message) => message.id === id));
  if (!sources.length || sources.some((source) => !source?.fromBot || source.authorId !== options.botId)) return null;
  const latest = sources.map((source) => source?.createdAt ?? "").sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1);
  if (!latest || !Number.isFinite(Date.parse(latest))) return null;
  const existing = options.existing.find((memory) => memory.key === item.key);
  if (existing && (existing.pinned || existing.suppressed || Date.parse(existing.lastObservedAt) >= Date.parse(latest))) return null;
  return { guildId: options.guildId, subjectType: "user", subjectId: options.botId, category: item.category,
    key: item.key, content: item.content, confidence: 0.9, salience: 0.8, pinned: false, suppressed: false,
    sourceEventId: options.sourceEventId, lastObservedAt: latest };
}

