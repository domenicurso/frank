import { getExecutionDiagnostics } from "@/delivery/executor";
import { getFrankQueueDiagnostics } from "@/scheduling/store";
import { getFrankWorkerDiagnostics } from "@/scheduling/worker";
import { logInfo, logWarn } from "@/log";
import fs from "node:fs";
import path from "node:path";

const diagnosticsFlag = process.env.FRANK_DIAGNOSTICS?.trim().toLowerCase();

const DIAGNOSTICS_ENABLED =
  diagnosticsFlag === "1" ||
  diagnosticsFlag === "true" ||
  diagnosticsFlag === "yes" ||
  diagnosticsFlag === "on";

const DIAGNOSTICS_INTERVAL_MS = 10_000;
const STALL_WARNING_MS = 20_000;
const STALL_LOG_PATH = path.join(process.cwd(), "frank-crash.log");

let diagnosticsInterval: NodeJS.Timeout | null = null;
let lastProgressSignature: string | null = null;
let lastProgressAt = 0;
let lastStallSignature: string | null = null;

function appendStallLog(label: string, payload: unknown) {
  try {
    fs.appendFileSync(
      STALL_LOG_PATH,
      `\n[${new Date().toISOString()}] ${label}\n${JSON.stringify(payload, null, 2)}\n`,
    );
  } catch {
    // Best effort only.
  }
}

function toMegabytes(bytes: number) {
  return Number((bytes / (1024 * 1024)).toFixed(1));
}

function summarizeActiveHandles() {
  const getActiveHandles = (
    process as typeof process & {
      _getActiveHandles?: () => unknown[];
    }
  )._getActiveHandles;

  if (!getActiveHandles) {
    return [];
  }

  const counts = new Map<string, number>();
  for (const handle of getActiveHandles()) {
    const type =
      handle && typeof handle === "object" && "constructor" in handle
        ? (handle as { constructor?: { name?: string } }).constructor?.name ??
          "unknown"
        : typeof handle;
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([type, count]) => ({ type, count }))
    .sort((left, right) => right.count - left.count);
}

function summarizeActiveRequests() {
  const getActiveRequests = (
    process as typeof process & {
      _getActiveRequests?: () => unknown[];
    }
  )._getActiveRequests;

  if (!getActiveRequests) {
    return [];
  }

  const counts = new Map<string, number>();
  for (const request of getActiveRequests()) {
    const type =
      request && typeof request === "object" && "constructor" in request
        ? (request as { constructor?: { name?: string } }).constructor?.name ??
          "unknown"
        : typeof request;
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([type, count]) => ({ type, count }))
    .sort((left, right) => right.count - left.count);
}

export function captureRuntimeDiagnostics() {
  const memory = process.memoryUsage();

  return {
    uptimeSec: Math.round(process.uptime()),
    memoryMb: {
      rss: toMegabytes(memory.rss),
      heapTotal: toMegabytes(memory.heapTotal),
      heapUsed: toMegabytes(memory.heapUsed),
      external: toMegabytes(memory.external),
      arrayBuffers: toMegabytes(memory.arrayBuffers),
    },
    activeHandles: summarizeActiveHandles(),
    activeRequests: summarizeActiveRequests(),
  };
}

export async function captureDetailedRuntimeDiagnostics() {
  return {
    ...captureRuntimeDiagnostics(),
    worker: getFrankWorkerDiagnostics(),
    executor: getExecutionDiagnostics(),
    queue: await getFrankQueueDiagnostics(),
  };
}

function getActiveWorkSignature(
  diagnostics: Awaited<ReturnType<typeof captureDetailedRuntimeDiagnostics>>,
) {
  const queueStates = diagnostics.queue?.queueStates ?? [];
  const laneStates = diagnostics.queue?.laneStates ?? [];
  const concernStates = diagnostics.queue?.concernStates ?? [];
  const turnStates = diagnostics.queue?.turnStates ?? [];
  const activeExecutions = diagnostics.executor.activeExecutions;

  const hasActiveWork =
    activeExecutions.length > 0 ||
    (diagnostics.worker.inflightPromiseCount ?? 0) > 0 ||
    queueStates.some((entry) => entry.count > 0) ||
    laneStates.some((entry) => entry.status !== "idle" && entry.count > 0) ||
    concernStates.some(
      (entry) =>
        (entry.status === "queued" || entry.status === "generating") &&
        entry.count > 0,
    ) ||
    turnStates.some(
      (entry) =>
        (entry.status === "planned" || entry.status === "streaming") &&
        entry.count > 0,
    );

  if (!hasActiveWork) {
    return null;
  }

  return JSON.stringify({
    activeExecutions: activeExecutions.map((execution) => ({
      laneKey: execution.laneKey,
      turnId: execution.turnId,
      sentMessageCount: execution.sentMessageCount,
      snapshotId: execution.snapshotId,
    })),
    inflightLeaseIds: diagnostics.worker.inflightLeaseIds,
    queueStates,
    laneStates,
    concernStates,
    turnStates,
  });
}

function inspectForStall(
  diagnostics: Awaited<ReturnType<typeof captureDetailedRuntimeDiagnostics>>,
) {
  const signature = getActiveWorkSignature(diagnostics);
  const now = Date.now();

  if (!signature) {
    lastProgressSignature = null;
    lastProgressAt = 0;
    lastStallSignature = null;
    return;
  }

  if (signature !== lastProgressSignature) {
    lastProgressSignature = signature;
    lastProgressAt = now;
    lastStallSignature = null;
    return;
  }

  if (lastProgressAt === 0) {
    lastProgressAt = now;
    return;
  }

  const stalledForMs = now - lastProgressAt;
  if (stalledForMs < STALL_WARNING_MS || lastStallSignature === signature) {
    return;
  }

  lastStallSignature = signature;
  const payload = {
    stalledForMs,
    diagnostics,
  };
  logWarn("runtime", "stall_detected", payload);
  appendStallLog("stall_detected", payload);
}

export function startRuntimeDiagnostics() {
  if (!DIAGNOSTICS_ENABLED || diagnosticsInterval) {
    return;
  }

  diagnosticsInterval = setInterval(() => {
    void captureDetailedRuntimeDiagnostics().then((diagnostics) => {
      logInfo("runtime", "diagnostics", diagnostics);
      inspectForStall(diagnostics);
    });
  }, DIAGNOSTICS_INTERVAL_MS);
  diagnosticsInterval.unref?.();

  logInfo("runtime", "diagnostics_started", {
    intervalMs: DIAGNOSTICS_INTERVAL_MS,
  });
}

export function stopRuntimeDiagnostics() {
  if (!diagnosticsInterval) {
    return;
  }

  clearInterval(diagnosticsInterval);
  diagnosticsInterval = null;
}
