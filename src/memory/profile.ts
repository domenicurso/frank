import type { MemoryEvidence, MemoryProfile, MemorySubject } from "@/memory/types";

function decayedEvidenceScore(item: MemoryEvidence) {
  const ageDays = Math.max(0, (Date.now() - Date.parse(item.lastObservedAt)) / 86_400_000);
  const decayRate = item.category === "recent_arc" ? 0.18 : item.category === "relationships" ? 0.1 : 0.05;
  return item.salience * Math.max(0.35, 1 - ageDays * decayRate) + item.confidence * 0.2 + (item.pinned ? 0.35 : 0);
}

export function buildProfileFromEvidence(subject: MemorySubject, evidence: MemoryEvidence[]): MemoryProfile {
  const sortedEvidence = [...evidence].sort((left, right) =>
    Number(right.pinned) - Number(left.pinned) || decayedEvidenceScore(right) - decayedEvidenceScore(left));
  const profile: MemoryProfile["profile"] = {
    identity: [], preferences: [], projects: [], relationships: [], habits: [], goals: [], recent_arc: [],
  };
  for (const item of sortedEvidence) {
    const bucket = profile[item.category];
    if (!bucket.includes(item.content) && bucket.length < 3) bucket.push(item.content);
  }
  const summaryParts = [profile.identity[0], profile.projects[0], profile.preferences[0], profile.goals[0]]
    .filter((value): value is string => Boolean(value)).map((value) => value.trim().replace(/[. ]+$/g, ""));
  return { ...subject, profile, summary: summaryParts.length ? `${summaryParts.join(". ")}.` :
    `${subject.displayName} has a light profile built from recent conversation.`,
    topEvidence: sortedEvidence.slice(0, 8), updatedAt: new Date().toISOString() };
}

export function buildRetrievalSummary(profile: MemoryProfile) { return profile.summary; }

export function compactProfileLines(profile: MemoryProfile) {
  const categories = Object.entries(profile.profile);
  const first = categories.flatMap(([category, values]) => values[0] ? [`${category}: ${values[0]}`] : []);
  const second = categories.flatMap(([category, values]) => values[1] ? [`${category}: ${values[1]}`] : []);
  return [...first, ...second].slice(0, 8);
}
