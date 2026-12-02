import { generateObject } from "ai";
import { z } from "zod";
import { FRANK_MEMORY_EXTRACTION_TIMEOUT_MS } from "@/runtime/limits";
import { FRANK_PROCESSOR_MODEL, openrouter } from "@/runtime/modelProvider";
import { renderVisibleMessage } from "@/conversation/messageContext";
import { logError } from "@/log";
import type { MemoryEvidence } from "@/memory/types";
import type { VisibleMessage } from "@/conversation/contextTypes";

const extractionSchema = z.object({ items: z.array(z.object({
  subjectType: z.enum(["user", "project", "relationship", "server"]),
  subjectId: z.string().min(1).max(120), displayName: z.string().min(1).max(120),
  category: z.enum(["identity", "preferences", "projects", "relationships", "habits", "goals", "recent_arc"]),
  key: z.string().min(1).max(64), content: z.string().min(1).max(220),
  confidence: z.number().min(0).max(1), salience: z.number().min(0).max(1),
})).max(12) });
const instructions = `Extract durable memory from a Discord chat batch.

Return only information worth remembering later.
If nothing in this batch is worth long-term memory, return zero items.

Good memory:
- durable preferences
- active projects
- goals
- stable self-description
- relationships that matter for continuity
- meaningful recent arc when it helps future coherence

Bad memory:
- one-off jokes
- filler chatter
- temporary mood unless it clearly matters
- trivial details that should not dominate future memory
- routine use of Frank's name or obvious direct-addressing with no new information
- generic "help me", "lol", "bruh", or boilerplate banter unless it reveals a durable goal or project
- isolated weird exchanges that should not become the person's main remembered trait
- test prompts, ping checks, mention checks, reply checks, or "can you see this image" style validation chatter
- one-off moderation corrections unless they represent a repeated durable boundary
- repeated restatements of the same project or goal in slightly different words
- dev changelog details, diff summaries, cleanup notes, or implementation logs unless they reflect a genuinely new durable project state
- generic "talks to Frank", "knows Frank", or "uses Frank's name" relationship items unless there is a real social fact underneath
- image visibility checks, channel formatting checks, or message deletion cleanup requests

Subject id rules:
- For user subjects, use the exact Discord user id shown in the transcript.
- For server subjects, use the guild id: the guild id supplied in the input
- For project or relationship subjects, use concise stable ids like "frank-runtime" or "user123:partner".
- For user display names, use the participant name exactly as shown in the transcript.

Keys should be stable kebab-case and concise.

Profile realism rules:
- Be conservative. Fewer memories is better than polluted memory, only include big, relevant items.
- Usually emit 0-4 items for a batch, not the maximum.
- Prefer one strong memory item over several weak variants of the same idea.
- Avoid extracting implementation-testing behavior as a personality trait.`;

export async function extractMemoryWithModel(guildId: string, messages: VisibleMessage[], sourceEventId: string | null,
  options: { abortSignal?: AbortSignal } = {}): Promise<Array<Omit<MemoryEvidence, "id"> & { displayName: string }> | null> {
  if (!process.env.OPENROUTER_API_KEY || messages.length === 0) return null;
  try {
    const { object } = await generateObject({
      model: openrouter(FRANK_PROCESSOR_MODEL), schema: extractionSchema, temperature: 0.1,
      abortSignal: options.abortSignal ?? AbortSignal.timeout(FRANK_MEMORY_EXTRACTION_TIMEOUT_MS),
      system: instructions,
      prompt: `Guild id: ${guildId}\nParticipants:\n${[...new Set(messages.map(message => `${message.authorName} (${message.authorId})`))].join("\n")}

Transcript:
${messages.map(message => `${renderVisibleMessage(message, messages)} (${message.authorId})`).join("\n")}`,
    });
    return object.items.map(item => ({ ...item, guildId, pinned: false, suppressed: false, sourceEventId,
      lastObservedAt: messages.at(-1)?.createdAt ?? new Date().toISOString() }));
  } catch (error) {
    logError("processor", "Memory extractor failed", error, { model: FRANK_PROCESSOR_MODEL, guildId, sourceEventId });
    return null;
  }
}
