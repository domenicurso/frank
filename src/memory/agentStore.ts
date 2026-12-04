import { memoryDirectory } from "@/memory/identity/directory";
import { sequelize } from "@/database";
import { FrankMemoryEvidenceRecord, FrankMemoryProfileRecord } from "@/database/stateStore";
import { buildProfileFromEvidence } from "@/memory/profile";
import { storedMemoryEvidence } from "@/memory/profiles";
import { groundedMemory, type MemoryProposal } from "@/memory/agentPolicy";
import type { VisibleMessage } from "@/conversation/contextTypes";

export async function applyMemoryProposal(guildId: string, proposal: MemoryProposal, messages: VisibleMessage[]) {
  const grounded = groundedMemory(proposal, messages, await memoryDirectory(guildId, messages));
  if (!grounded) return null;
  return sequelize.transaction(async transaction => {
    const where = { guildId, subjectType: "user" as const, subjectId: proposal.personId };
    const existing = await FrankMemoryEvidenceRecord.findAll({ where, transaction });
    const matching = existing.filter(record => record.memoryKey === proposal.key);
    if (matching.some(record => record.pinned || record.suppressed || record.lastObservedAt.getTime() > grounded.observedAt)) return null;
    const record = matching[0];
    if (proposal.action === "retire") {
      if (!record) return null;
      await record.update({ suppressed: true }, { transaction });
    } else {
      if (record?.content === proposal.content && record.category === proposal.category) return null;
      const values = { ...where, memoryKey: proposal.key, category: proposal.category, content: proposal.content,
        confidence: 0.85, salience: 0.8, pinned: false, suppressed: false,
        sourceEventId: proposal.sourceMessageIds[0] ?? null, lastObservedAt: new Date(grounded.observedAt) };
      if (record) await record.update(values, { transaction });
      else await FrankMemoryEvidenceRecord.create(values, { transaction });
    }
    const subject = { ...where, displayName: grounded.person.names[0] ?? proposal.personId };
    const active = await FrankMemoryEvidenceRecord.findAll({ where: { ...where, suppressed: false }, transaction });
    const profile = buildProfileFromEvidence(subject, active.map(storedMemoryEvidence));
    await FrankMemoryProfileRecord.upsert({ ...where, displayName: profile.displayName, summary: profile.summary,
      profile: JSON.stringify(profile.profile) }, { transaction });
    return subject;
  });
}
