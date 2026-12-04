import { FrankMemoryEvidenceRecord } from "@/database/stateStore";
import { listPeople } from "@/memory/identity/store";
import { knownNames } from "@/memory/identity/resolution";

export type RecallQuery = { query: string; personId?: string };

export async function recallMemory(guildId: string, request: RecallQuery) {
  const records = await FrankMemoryEvidenceRecord.findAll({ where: { guildId, suppressed: false,
    ...(request.personId ? { subjectId: request.personId, subjectType: "user" } : {}) },
    order: [["lastObservedAt", "DESC"]], limit: 1000 });
  const people = await listPeople(guildId);
  const names = new Map(people.map(person => [person.id, knownNames(person).join(" / ")]));
  const terms = [...new Set(request.query.toLocaleLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) ?? [])];
  return records.map(record => {
    const text = `${record.content} ${record.memoryKey} ${names.get(record.subjectId) ?? ""}`.toLocaleLowerCase();
    const matches = terms.filter(term => text.includes(term)).length;
    const ageDays = Math.max(0, (Date.now() - record.lastObservedAt.getTime()) / 86400_000);
    const recency = 1 / (1 + ageDays / (record.category === "recent_arc" ? 7 : 90));
    return { record, matches, score: matches * 3 + Number(record.pinned) + recency };
  }).filter(hit => hit.matches > 0 || (terms.length === 0 && !!request.personId))
    .sort((left, right) => right.score - left.score).slice(0, 6).map(({ record }) => ({
      personId: record.subjectId, names: names.get(record.subjectId) ?? record.subjectId,
      category: record.category, content: record.content, observedAt: record.lastObservedAt.toISOString(),
      source: record.sourceEventId, pinned: record.pinned,
    }));
}
