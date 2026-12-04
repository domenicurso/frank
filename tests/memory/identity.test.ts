import { expect, test } from "bun:test";
import { groundedName } from "@/memory/identity/learning";
import { containsPersonName, referencedPeople, uniqueNameReference } from "@/memory/identity/resolution";
import { conversationMessage } from "@tests/fixtures/conversation";
import type { PersonIdentity } from "@/memory/identity/store";

const celts: PersonIdentity = { id: "celts-id", username: "celts", displayName: "Mechanical", preferredName: "Daniyal",
  aliases: ["Dani"], blockedAliases: [], origins: {} };
const bonjour: PersonIdentity = { ...celts, id: "bonjour-id", username: "bonjour", displayName: "Fruity", preferredName: "Seb", aliases: [] };

test("known aliases resolve people absent from the current chat without substring matches", () => {
  expect(referencedPeople("daniyal is a troll and so is seb", [celts, bonjour]).map(person => person.id)).toEqual(["celts-id", "bonjour-id"]);
  expect(referencedPeople("the same thing", [{ ...celts, preferredName: "Sam", aliases: [] }])).toEqual([]);
  expect(containsPersonName("hey DANI", "Dani")).toBe(true);
  const ambiguous = [{ id: "one", names: ["Seb"] }, { id: "two", names: ["Seb"] }];
  expect(uniqueNameReference("seb is here", "one", ambiguous)).toBe(false);
});

test("new aliases require direct self identification or an explicit account-to-name link", () => {
  const proposal = { personId: "person", name: "Seb", sourceMessageId: "human" };
  const source = conversationMessage({ authorId: "person", content: "call me Seb" });
  expect(groundedName(proposal, [source])).toBe(true);
  for (const content of ["im not Seb", "im sad that Seb left", "Seb is a troll"]) {
    expect(groundedName(proposal, [{ ...source, content }])).toBe(false);
  }
  const link = { ...source, authorId: "dom", content: "<@person> is Seb",
    mentionedUsers: [{ id: "person", displayName: "Fruity", username: "bonjour" }] };
  expect(groundedName(proposal, [link])).toBe(true);
  expect(groundedName(proposal, [{ ...link, content: "Seb is a troll <@person>" }])).toBe(false);
  expect(groundedName(proposal, [{ ...source, fromBot: true }])).toBe(false);
});
