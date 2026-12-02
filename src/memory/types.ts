export type MemorySubjectType =
  | "user"
  | "project"
  | "relationship"
  | "server";

export type MemoryCategory =
  | "identity"
  | "preferences"
  | "projects"
  | "relationships"
  | "habits"
  | "goals"
  | "recent_arc";

export type MemorySubject = {
  subjectType: MemorySubjectType;
  subjectId: string;
  guildId: string;
  displayName: string;
};

export type MemoryEvidence = {
  id: string;
  guildId: string;
  subjectType: MemorySubjectType;
  subjectId: string;
  category: MemoryCategory;
  key: string;
  content: string;
  confidence: number;
  salience: number;
  pinned: boolean;
  suppressed: boolean;
  sourceEventId: string | null;
  lastObservedAt: string;
};

export type ProfileSummary = {
  headline: string;
  bullets: string[];
};

export type MemoryProfile = MemorySubject & {
  summary: string;
  profile: Record<MemoryCategory, string[]>;
  topEvidence: MemoryEvidence[];
  updatedAt: string;
};

export type MemoryCorrection = {
  guildId: string;
  subjectType: MemorySubjectType;
  subjectId: string;
  evidenceId: string | null;
  action: "pin" | "suppress" | "forget" | "correct";
  replacementContent?: string;
};

export type SnapshotMemoryBlock = {
  subject: string;
  summary: string;
};
