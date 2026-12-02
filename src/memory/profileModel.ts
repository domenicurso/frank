import { generateObject } from "ai";
import { z } from "zod";
import { FRANK_MEMORY_PROFILE_TIMEOUT_MS } from "@/runtime/limits";
import { FRANK_PROCESSOR_MODEL, openrouter } from "@/runtime/modelProvider";
import { logError } from "@/log";
import type { MemoryEvidence, MemoryProfile } from "@/memory/types";

const memories = z.array(z.string().max(220)).max(3);
const profileSchema = z.object({ summary: z.string().min(1).max(400), profile: z.object({
  identity: memories, preferences: memories, projects: memories, relationships: memories,
  habits: memories, goals: memories, recent_arc: memories,
}) });
const instructions = `You are synthesizing a human-like memory profile for a Discord character bot.

Goal:
- produce a compact, coherent profile that feels like what a person would remember
- emphasize durable, important details
- avoid over-weighting minor trivia
- prefer ongoing goals, projects, and stable preferences over one-off recent arcs
- only include recent-arc material if it still matters for continuity or is unusually salient
- keep each bullet concrete and natural
- do not repeat the same theme across projects, goals, and recent_arc
- if two evidence items say nearly the same thing, merge them into one cleaner memory
- use preferences for durable tastes or boundaries, not every isolated correction or annoyance
- keep the summary and buckets feeling like a person's mental model, not a changelog
- avoid relationship bullets that only say the user talks to Frank or knows Frank
- avoid recent_arc bullets that just summarize code diffs, cleanup, or debugging unless that state truly matters later
- prefer leaving a bucket empty over filling it with weak or noisy trivia
- summarize the person, not the transcript
- do not invent facts beyond the evidence`;

export async function synthesizeProfileWithModel(displayName: string, evidence: MemoryEvidence[],
  options: { abortSignal?: AbortSignal } = {}): Promise<Pick<MemoryProfile, "summary" | "profile"> | null> {
  if (!process.env.OPENROUTER_API_KEY || evidence.length === 0) return null;
  try {
    const { object } = await generateObject({
      model: openrouter(FRANK_PROCESSOR_MODEL), schema: profileSchema, temperature: 0.2,
      abortSignal: options.abortSignal ?? AbortSignal.timeout(FRANK_MEMORY_PROFILE_TIMEOUT_MS), system: instructions,
      prompt: `Subject: ${displayName}\n\nEvidence:\n${evidence.map(item =>
        `- [${item.category}] ${item.content} (salience=${item.salience.toFixed(2)}, confidence=${item.confidence.toFixed(2)}, pinned=${item.pinned})`).join("\n")}`,
    });
    return object;
  } catch (error) {
    logError("processor", "Profile synthesis failed", error, { model: FRANK_PROCESSOR_MODEL, displayName });
    return null;
  }
}
