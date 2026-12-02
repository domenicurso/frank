import { frankDebug } from "@/runtime/debug";
import { buildProfileFromEvidence } from "@/memory/profile";
import { synthesizeProfileWithModel } from "@/memory/profileModel";
import { getMemoryProfile, listMemoryEvidence, upsertMemoryProfile } from "@/database/stateStore";
import type { FrankMemoryEvidenceRecord } from "@/database/stateStore";
import type { MemoryEvidence, MemorySubjectType } from "@/memory/types";

export function storedMemoryEvidence(record: FrankMemoryEvidenceRecord): MemoryEvidence {
  return { id: String(record.id), guildId: record.guildId, subjectType: record.subjectType,
    subjectId: record.subjectId, category: record.category, key: record.memoryKey, content: record.content,
    confidence: record.confidence, salience: record.salience, pinned: record.pinned, suppressed: record.suppressed,
    sourceEventId: record.sourceEventId, lastObservedAt: record.lastObservedAt.toISOString() };
}

export async function refreshSubjectProfile(guildId: string, subjectType: MemorySubjectType, subjectId: string,
  options: { displayName?: string; abortSignal?: AbortSignal } = {}) {
  const active = (await listMemoryEvidence(guildId, subjectType, subjectId)).filter((record) => !record.suppressed);
  if (!active.length) return null;
  const existing = await getMemoryProfile(guildId, subjectType, subjectId);
  const displayName = options.displayName || existing?.displayName || subjectId;
  const fallback = buildProfileFromEvidence({ guildId, subjectType, subjectId, displayName }, active.map(storedMemoryEvidence));
  const synthesized = await synthesizeProfileWithModel(displayName, fallback.topEvidence, options);
  const profile = synthesized ? { ...fallback, summary: synthesized.summary, profile: synthesized.profile } : fallback;
  await upsertMemoryProfile(profile);
  frankDebug("memory", "refresh_profile.output", { guildId, subjectId, summary: profile.summary });
  return profile;
}

export async function getProfileForCommand(guildId: string, subjectType: MemorySubjectType, subjectId: string) {
  return await getMemoryProfile(guildId, subjectType, subjectId) ?? refreshSubjectProfile(guildId, subjectType, subjectId);
}
