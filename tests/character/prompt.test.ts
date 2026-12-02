import { afterEach, expect, setSystemTime, test } from "bun:test";
import { buildCharacterUserPrompt } from "@/character/prompt";
import { conversationSnapshot } from "@tests/fixtures/conversation";

afterEach(() => { setSystemTime(); });

test("each turn gets the Eastern calendar date and EST time across UTC midnight", () => {
  setSystemTime(new Date("2026-12-03T01:30:00Z"));
  const context = buildCharacterUserPrompt(conversationSnapshot());
  expect(context).toContain("Wednesday, December 2, 2026");
  expect(context).toContain("8:30:00 PM EST");
  expect(context).not.toContain("2026-12-03");
});

test("Eastern time follows daylight saving instead of drifting an hour in summer", () => {
  setSystemTime(new Date("2027-07-03T01:30:00Z"));
  const context = buildCharacterUserPrompt(conversationSnapshot());
  expect(context).toContain("July 2, 2027");
  expect(context).toContain("9:30:00 PM EDT");
});
