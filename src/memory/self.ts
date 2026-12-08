import { checkpointMemory, unseenMemoryMessages } from "@/memory/checkpoint";
import { logError } from "@/log";
import { buildProfileFromEvidence } from "@/memory/profile";
import { storedMemoryEvidence } from "@/memory/profiles";
import { selfMemoryCandidate } from "@/memory/selfEvidence";
import { extractSelfMemory } from "@/memory/selfModel";
import { getChannelRuntime, getMemoryProfile, listMemoryEvidence, upsertMemoryEvidence, upsertMemoryProfile } from "@/database/stateStore";
import type { VisibleMessage } from "@/conversation/contextTypes";

type SelfIdentity = { id: string; displayName: string };

export async function ensureSelfProfile(guildId: string, identity: SelfIdentity) {
  const existing = await getMemoryProfile(guildId, "user", identity.id);
  if (existing) return existing;
  const records = await listMemoryEvidence(guildId, "user", identity.id);
  if (!records.some((record) => record.memoryKey === "frank-identity")) {
    await upsertMemoryEvidence({ guildId, subjectType: "user", subjectId: identity.id, category: "identity",
      key: "frank-identity", content: "Frank Botello is dom's AI Discord bot and a regular in the group.",
      confidence: 1, salience: 1, pinned: true, suppressed: false, sourceEventId: null, lastObservedAt: new Date().toISOString() });
  }
  return saveSelfProfile(guildId, identity);
}

async function saveSelfProfile(guildId: string, identity: SelfIdentity) {
  const evidence = (await listMemoryEvidence(guildId, "user", identity.id)).filter((record) => !record.suppressed).map(storedMemoryEvidence);
  const profile = buildProfileFromEvidence({ guildId, subjectType: "user", subjectId: identity.id, displayName: identity.displayName }, evidence);
  await upsertMemoryProfile(profile);
  return profile;
}

export async function learnSelfMemoryFromChannel(options: {
  guildId: string; channelId: string; identity: SelfIdentity; sourceEventId?: string | null; abortSignal?: AbortSignal; messages?: VisibleMessage[];
}) {
  await ensureSelfProfile(options.guildId, options.identity);
  const messages = options.messages ?? (await getChannelRuntime(options.guildId, options.channelId)).visibleMessages.slice(-40);
  const own = messages.filter(message => message.fromBot && message.authorId === options.identity.id);
  const fresh = options.messages ? own : await unseenMemoryMessages(options.guildId, `self:${options.channelId}`, own);
  if (!fresh.length) return true;
  const existing = (await listMemoryEvidence(options.guildId, "user", options.identity.id)).map(storedMemoryEvidence);
  const items = await extractSelfMemory({ messages, existing, botId: options.identity.id, abortSignal: options.abortSignal,
    trace: { guildId: options.guildId, channelId: options.channelId, phase: "memory.self" } });
  if (items === null) return false;
  let changed = false;
  for (const item of items) {
    const candidate = selfMemoryCandidate(item, { messages, existing, guildId: options.guildId,
      botId: options.identity.id, sourceEventId: options.sourceEventId ?? null });
    if (candidate) {
      const result = await upsertMemoryEvidence(candidate);
      changed ||= result.changed;
      const index = existing.findIndex((memory) => memory.key === candidate.key);
      const stored = { ...candidate, id: String(result.record.id) };
      if (index < 0) existing.push(stored);
      else existing[index] = stored;
    }
  }
  if (changed) await saveSelfProfile(options.guildId, options.identity);
  if (!options.messages) await checkpointMemory(options.guildId, `self:${options.channelId}`, own);
  return true;
}

export async function retrieveSelfMemory(guildId: string, identity: SelfIdentity) {
  try {
    const profile = await ensureSelfProfile(guildId, identity);
    const lines = [...new Set(profile.topEvidence.filter((item) => item.key !== "frank-identity").map((item) => item.content))];
    if (!lines.length) return [];
    return [{ subject: "Frank's own remembered views (not statements about the current speaker)", summary: lines.join("\n") }];
  } catch (error) {
    logError("memory", "Could not retrieve Frank's self-memory", error, { guildId });
    return [];
  }
}
