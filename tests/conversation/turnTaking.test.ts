import { expect, test } from "bun:test";
import { clearHumanTyping, recordHumanTyping, relevantTypingWait, responsePause, waitForTurn } from "@/conversation/turnTaking";

test("typing pauses concern participants, ignores unrelated typists, and expires", () => {
  recordHumanTyping("room", "dom", 10_000);
  expect(relevantTypingWait("room", ["dom"], 11_000)).toBe(2000);
  expect(relevantTypingWait("room", ["sammy"], 11_000)).toBe(0);
  expect(relevantTypingWait("room", ["dom"], 17_000)).toBe(0);
  clearHumanTyping("room", "dom");
  expect(relevantTypingWait("room", ["dom"], 11_000)).toBe(0);
});

test("quick short replies have reading time while slow generation already satisfies that budget", () => {
  const options = { text: "nah", isFirst: true, elapsedMs: 10, variation: 0 };
  expect(responsePause(options)).toBeGreaterThan(1000);
  expect(responsePause({ ...options, elapsedMs: 10_000 })).toBe(0);
  expect(responsePause({ ...options, isFirst: false })).toBeLessThan(responsePause(options));
});

test("typing waits stop promptly on interruption", async () => {
  recordHumanTyping("abort-room", "dom");
  const controller = new AbortController();
  const waiting = waitForTurn("abort-room", ["dom"], controller.signal);
  controller.abort();
  await expect(waiting).rejects.toThrow();
});
