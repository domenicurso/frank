import { expect, test } from "bun:test";
import { resolveDiscordReply } from "@/conversation/discordReply";

const parent = { id: "123", content: "hello" };
const reference = (fetchReference: () => Promise<typeof parent>, cached?: typeof parent) => ({
  id: "789", reference: { messageId: "123" },
  channel: { messages: { cache: { get: () => cached } } }, fetchReference,
});

test("uncached Discord replies resolve their parent even without a mention", async () => {
  expect(await resolveDiscordReply(reference(async () => parent))).toBe(parent);
});

test("cached reply references avoid a network request", async () => {
  expect(await resolveDiscordReply(reference(async () => { throw new Error("Must use cache"); }, parent))).toBe(parent);
});

test("a deleted reply parent does not discard the incoming message", async () => {
  expect(await resolveDiscordReply(reference(async () => { throw new Error("Unknown message"); }))).toBeNull();
});
