import { expect, test } from "bun:test";
import { groundedMemory, type MemoryProposal } from "@/memory/agentPolicy";
import { memoryRecipients } from "@/memory/people";
import { conversationMessage } from "@tests/fixtures/conversation";

const sam = { id: "sam", username: "sammy", displayName: "Sam" };
const source = conversationMessage({ content: "Sam starts a new job monday", mentionedUsers: [sam] });
const proposal: MemoryProposal = { personId: "sam", key: "new-job", category: "recent_arc",
  content: "Dom says Sam starts a new job Monday", sourceMessageIds: [source.id], action: "remember" };

test("third-person facts resolve mentions and named people without assigning them to the speaker", () => {
  expect(groundedMemory(proposal, [source])?.person.id).toBe("sam");
  const named = { ...source, mentionedUsers: [] };
  const prior = conversationMessage({ id: "prior", authorId: "sam", authorName: "Sam", authorUsername: "sammy" });
  expect(groundedMemory(proposal, [prior, named])?.person.id).toBe("sam");
  expect(memoryRecipients([source], "dom")).toEqual(["dom", "sam"]);
});

test("unknown subjects, absent citations, ambiguous names, and incidental substrings are rejected", () => {
  expect(groundedMemory({ ...proposal, personId: "invented" }, [source])).toBeNull();
  expect(groundedMemory({ ...proposal, sourceMessageIds: ["missing"] }, [source])).toBeNull();
  expect(groundedMemory(proposal, [{ ...source, fromBot: true }])).toBeNull();
  const samMessage = conversationMessage({ id: "prior", authorId: "sam", authorName: "Sam", authorUsername: "sammy" });
  const otherSam = conversationMessage({ id: "other", authorId: "sam2", authorName: "Sam", authorUsername: "sam2" });
  expect(groundedMemory(proposal, [samMessage, otherSam, { ...source, mentionedUsers: [] }])).toBeNull();
  expect(groundedMemory(proposal, [samMessage, { ...source, mentionedUsers: [], content: "same job" }])).toBeNull();
});


test("edited facts use their revision time and invalid source dates cannot be persisted", () => {
  const editedAt = "2026-12-03T18:00:00Z";
  expect(groundedMemory(proposal, [{ ...source, lastEdit: { editedAt, oldContent: "old" } }])?.observedAt).toBe(Date.parse(editedAt));
  expect(groundedMemory(proposal, [{ ...source, createdAt: "invalid" }])).toBeNull();
});
