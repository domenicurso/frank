import { frankDebug } from "@/runtime/debug";
import type { InvalidationReason, ResponseSnapshot } from "@/character/types";

type ExecutionScope = { channelId: string; laneKey: string };
type ActiveExecution = ExecutionScope & {
  snapshot: ResponseSnapshot; controller: AbortController; sentMessageCount: number; turnId: string;
};
const executions = new Map<string, ActiveExecution>();

function key(scope: ExecutionScope): string {
  return JSON.stringify([scope.channelId, scope.laneKey]);
}

export function registerExecution(execution: ActiveExecution): void {
  executions.set(key(execution), execution);
}

export function finishExecution(scope: ExecutionScope, snapshotId: string): void {
  if (executions.get(key(scope))?.snapshot.id === snapshotId) executions.delete(key(scope));
}

export function markExecutionSent(scope: ExecutionScope, snapshotId: string, count: number): void {
  const active = executions.get(key(scope));
  if (active?.snapshot.id === snapshotId) active.sentMessageCount = count;
}

export function interruptLaneExecution(scope: ExecutionScope, reason: InvalidationReason): boolean {
  const active = executions.get(key(scope));
  if (!active) return false;
  active.controller.abort(reason);
  return true;
}

export function hasActiveExecution(scope: ExecutionScope): boolean {
  return executions.has(key(scope));
}

export function getActiveExecutionState(scope: ExecutionScope) {
  const active = executions.get(key(scope));
  return active ? { laneKey: active.laneKey, turnId: active.turnId, channelId: active.channelId,
    sentMessageCount: active.sentMessageCount, snapshotId: active.snapshot.id } : null;
}

export function abortAllActiveExecutions(reason: InvalidationReason): void {
  for (const active of executions.values()) {
    frankDebug("executor", "abort_all", { laneKey: active.laneKey, channelId: active.channelId,
      snapshotId: active.snapshot.id, reason });
    active.controller.abort(reason);
  }
}

export function getExecutionDiagnostics() {
  return { activeExecutionCount: executions.size, activeExecutions: [...executions.values()].map(active => ({
    laneKey: active.laneKey, turnId: active.turnId, channelId: active.channelId, snapshotId: active.snapshot.id,
    anchorMessageId: active.snapshot.anchorMessageId, sentMessageCount: active.sentMessageCount,
  })) };
}
