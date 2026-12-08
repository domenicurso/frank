import { expect, test } from "bun:test";
import { finishExecution, getActiveExecutionState, hasActiveExecution, interruptLaneExecution,
  markExecutionSent, registerExecution } from "@/delivery/activeExecutions";
import { conversationSnapshot } from "@tests/fixtures/conversation";

test("the same speaker's executions in different channels remain independent", () => {
  const left = { channelId: "left", laneKey: "author:dom" };
  const right = { channelId: "right", laneKey: "author:dom" };
  const first = new AbortController();
  const second = new AbortController();
  registerExecution({ ...left, snapshot: { ...conversationSnapshot(), id: "first", channelId: left.channelId },
    controller: first, sentMessageCount: 0, turnId: "turn-left" });
  registerExecution({ ...right, snapshot: { ...conversationSnapshot(), id: "second", channelId: right.channelId },
    controller: second, sentMessageCount: 0, turnId: "turn-right" });
  try {
    markExecutionSent(left, "first", 1);
    expect(getActiveExecutionState(right)?.sentMessageCount).toBe(0);
    expect(interruptLaneExecution(left, "new_direct_message")).toBe(true);
    expect(first.signal.aborted).toBe(true);
    expect(second.signal.aborted).toBe(false);
    finishExecution(left, "first");
    expect(hasActiveExecution(right)).toBe(true);
  } finally { finishExecution(left, "first"); finishExecution(right, "second"); }
});

test("an old execution finishing cannot remove or update its replacement", () => {
  const scope = { channelId: "replacement", laneKey: "author:dom" };
  registerExecution({ ...scope, snapshot: { ...conversationSnapshot(), id: "new" },
    controller: new AbortController(), sentMessageCount: 0, turnId: "new-turn" });
  try {
    finishExecution(scope, "old");
    markExecutionSent(scope, "old", 3);
    expect(getActiveExecutionState(scope)?.snapshotId).toBe("new");
    expect(getActiveExecutionState(scope)?.sentMessageCount).toBe(0);
  } finally { finishExecution(scope, "new"); }
});
