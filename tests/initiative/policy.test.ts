import { expect, test } from "bun:test";
import { conversationMessage } from "@tests/fixtures/conversation";
import { groundedInitiative, initiativeAllowed, initiativeContextKey, notificationAllowed,
  withoutGeneratedMentions, type InitiativeProposal } from "@/initiative/policy";

const now = Date.parse("2026-12-02T18:00:00Z");
const source = conversationMessage({ content: "frank remind me to check the download in an hour", mentionsBot: true });
const proposal: InitiativeProposal = { action: "follow_up", kind: "requested_reminder", sourceMessageId: source.id,
  recipientId: source.authorId, sourceQuote: source.content, reason: "check the download",
  dueAt: new Date(now + 3600_000).toISOString(), notify: true };

test("initiative must cite a real human, exact supporting quote, recipient, and bounded future time", () => {
  expect(groundedInitiative(proposal, [source], now)?.notify).toBe(true);
  for (const change of [{ sourceMessageId: "invented" }, { recipientId: "other" }, { sourceQuote: "invented" },
    { sourceQuote: "" }, { reason: "" }, { dueAt: "garbage" }, { dueAt: new Date(now).toISOString() },
    { dueAt: new Date(now + 2 * 86400_000).toISOString() }, { action: "quiet" as const }]) {
    expect(groundedInitiative({ ...proposal, ...change }, [source], now)).toBeNull();
  }
  expect(groundedInitiative(proposal, [{ ...source, fromBot: true }], now)).toBeNull();
});

test("a model's wish to notify is insufficient without an explicit request directed at Frank", () => {
  expect(groundedInitiative({ ...proposal, kind: "callback" }, [source], now)?.notify).toBe(false);
  expect(groundedInitiative(proposal, [{ ...source, mentionsBot: false }], now)?.notify).toBe(false);
  const message = { ...source, content: "dont remind me about the download" };
  expect(groundedInitiative({ ...proposal, sourceQuote: message.content }, [message], now)?.notify).toBe(false);
  const casual = { ...source, content: "im downloading it tonight" };
  expect(groundedInitiative({ ...proposal, sourceQuote: casual.content }, [casual], now)?.notify).toBe(false);
});

test("quiet hours, recent activity, daily budget, and spacing are harness decisions", () => {
  const options = { now, lastActivityAt: now - 600_000, recentAttempts: [] };
  expect(initiativeAllowed(options)).toBe(true);
  expect(initiativeAllowed({ ...options, now: Date.parse("2026-12-03T04:00:00Z") })).toBe(false);
  expect(initiativeAllowed({ ...options, now: Date.parse("2026-12-03T14:00:00Z") })).toBe(false);
  expect(initiativeAllowed({ ...options, recentAttempts: [now - 3600_000] })).toBe(false);
  expect(initiativeAllowed({ ...options, recentAttempts: [now - 5 * 3600_000, now - 10 * 3600_000] })).toBe(false);
  expect(initiativeAllowed({ ...options, lastActivityAt: NaN })).toBe(false);
});

test("notification opt-outs, ignores, and a 24-hour per-person budget override the model", () => {
  const options = { requested: true, optedOut: false, ignored: false, lastPingAt: null, now };
  expect(notificationAllowed(options)).toBe(true);
  for (const change of [{ requested: false }, { optedOut: true }, { ignored: true }, { lastPingAt: now - 3600_000 }]) {
    expect(notificationAllowed({ ...options, ...change })).toBe(false);
  }
  expect(withoutGeneratedMentions("<@123> <@!456> <@&789> @everyone @here hi")).toBe("hi");
});

test("edits and deletions change the planning context even without a new human timestamp", () => {
  expect(initiativeContextKey([source])).not.toBe(initiativeContextKey([{ ...source, content: "cancel that" }]));
  expect(initiativeContextKey([source])).not.toBe(initiativeContextKey([]));
});

test("social callbacks can use Frank’s own topic without a deadline or notification", () => {
  const frank = conversationMessage({ id: "bot", authorId: "frank", fromBot: true, content: "that trailer looks good" });
  const social = { ...proposal, kind: "social" as const, sourceMessageId: frank.id, sourceQuote: frank.content,
    dueAt: new Date(now + 5 * 60_000).toISOString() };
  expect(groundedInitiative(social, [source, frank], now)?.notify).toBe(false);
  expect(groundedInitiative({ ...social, dueAt: new Date(now + 61 * 60_000).toISOString() }, [source, frank], now)).toBeNull();
  expect(groundedInitiative({ ...proposal, recipientId: "other" }, [source, conversationMessage({ authorId: "other" })], now)).toBeNull();
});
