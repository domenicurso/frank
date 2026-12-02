import { Op } from "sequelize";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { sequelize } from "@/database";
import { FrankEventRecord, FrankMemoryEvidenceRecord, FrankMemoryProfileRecord } from "@/database/stateStore";
import { buildProfileFromEvidence } from "@/memory/profile";
import { storedMemoryEvidence } from "@/memory/profiles";

const editSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), content: z.string().trim().min(1).max(1000) }),
  z.object({ action: z.literal("edit"), id: z.string().regex(/^\d+$/), content: z.string().trim().min(1).max(1000) }),
  z.object({ action: z.enum(["pin", "unpin", "hide", "restore"]), id: z.string().regex(/^\d+$/) }),
]);
export type MemoryEdit = z.infer<typeof editSchema>;
export type MemoryEditor = { guildId: string; target: string; displayName: string; editorId: string };

export async function editMemory(scope: MemoryEditor, input: MemoryEdit) {
  const edit = editSchema.parse(input);
  return sequelize.transaction(async transaction => {
    const where = { guildId: scope.guildId, subjectType: "user" as const, subjectId: scope.target };
    let record = edit.action === "add" ? null : await FrankMemoryEvidenceRecord.findOne({
      where: { ...where, id: edit.id }, transaction });
    if (edit.action !== "add" && !record) throw new RangeError("That memory no longer exists for this person in this server.");
    if (record?.suppressed && (edit.action === "restore" || edit.action === "edit")) {
      const newer = await FrankMemoryEvidenceRecord.findOne({ where: { ...where, memoryKey: record.memoryKey,
        suppressed: false, id: { [Op.ne]: record.id } }, transaction });
      if (newer) throw new RangeError("An active version of this memory already exists. Correct that entry instead.");
    }
    if (edit.action === "add") record = await FrankMemoryEvidenceRecord.create({ ...where, category: "identity",
      memoryKey: `manual:${randomUUID()}`, content: edit.content, confidence: 1, salience: 1,
      pinned: true, suppressed: false, sourceEventId: null, lastObservedAt: new Date() }, { transaction });
    else if (record) await record.update(memoryChanges(edit), { transaction });
    if (!record) throw new Error("Memory insertion did not return a record");
    const active = await FrankMemoryEvidenceRecord.findAll({ where: { ...where, suppressed: false }, transaction });
    const profile = buildProfileFromEvidence({ ...where, displayName: scope.displayName }, active.map(storedMemoryEvidence));
    await FrankMemoryProfileRecord.upsert({ ...where, displayName: profile.displayName, summary: profile.summary,
      profile: JSON.stringify(profile.profile) }, { transaction });
    const eventKey = `memory_corrected:${randomUUID()}`;
    const event = { type: "memory_corrected", eventKey, ...where, evidenceId: String(record.id),
      action: edit.action === "hide" ? "forget" : edit.action === "pin" ? "pin" : "correct",
      operation: edit.action, editorId: scope.editorId, createdAt: new Date().toISOString() };
    await FrankEventRecord.create({ eventKey, eventType: event.type, guildId: scope.guildId,
      eventTimestamp: new Date(), payload: JSON.stringify(event) }, { transaction });
    return String(record.id);
  });
}

function memoryChanges(edit: Exclude<MemoryEdit, { action: "add" }>) {
  if (edit.action === "edit") return { content: edit.content, pinned: true, suppressed: false, salience: 1, lastObservedAt: new Date() };
  if (edit.action === "pin" || edit.action === "unpin") return { pinned: edit.action === "pin" };
  return { suppressed: edit.action === "hide" };
}
