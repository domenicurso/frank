import { expect, test } from "bun:test";
import { selfMemoryCandidate } from "@/memory/selfEvidence";
import { conversationMessage } from "@tests/fixtures/conversation";
import type { MemoryEvidence } from "@/memory/types";

const item = { key: "celtics", category: "preferences" as const, content: "Frank supports the Celtics",
  sourceMessageIds: ["own"] };
const own = conversationMessage({ id: "own", authorId: "frank", fromBot: true,
  content: "im sticking with the celtics", createdAt: "2026-12-02T22:00:00Z" });
const options = { messages: [own, conversationMessage({ id: "human" })], existing: [] as MemoryEvidence[],
  guildId: "guild", botId: "frank", sourceEventId: "event" };

test("self-memory requires statements actually sent by Frank, rather than user claims or other bots", () => {
  expect(selfMemoryCandidate(item, options)).toMatchObject({ subjectId: "frank", content: item.content,
    lastObservedAt: own.createdAt, sourceEventId: "event" });
  expect(selfMemoryCandidate({ ...item, sourceMessageIds: ["human"] }, options)).toBeNull();
  expect(selfMemoryCandidate({ ...item, sourceMessageIds: ["invented"] }, options)).toBeNull();
  expect(selfMemoryCandidate(item, { ...options, botId: "different-bot" })).toBeNull();
});

test("pinned and suppressed views survive re-extraction, and old messages cannot revert a newer stance", () => {
  const candidate = selfMemoryCandidate(item, options);
  if (!candidate) throw new Error("Expected a valid candidate");
  const previous = { ...candidate, id: "1" };
  for (const existing of [{ ...previous, pinned: true }, { ...previous, suppressed: true },
    { ...previous, lastObservedAt: "2026-12-02T23:00:00Z" }, previous]) {
    expect(selfMemoryCandidate(item, { ...options, existing: [existing] })).toBeNull();
  }
  expect(selfMemoryCandidate(item, { ...options, existing: [{ ...previous,
    lastObservedAt: "2026-12-01T22:00:00Z", content: "Frank used to prefer another team" }] }))
    .toMatchObject({ key: "celtics", content: item.content });
});
