import { stopInitiativeWorker } from "@/initiative/worker";
import { client } from "@/client";
import { sequelize, stopBackgroundTasks } from "@/database";
import { captureRuntimeDiagnostics, stopRuntimeDiagnostics } from "@/diagnostics";
import { stopActivityUpdates } from "@/events/ready";
import { stopProcessingCleanup } from "@/events/ai";
import { stopFrankWorker } from "@/scheduling/worker";
import { logError, logInfo, logWarn } from "@/log";
import chalk from "chalk";
import fs from "node:fs";
import path from "node:path";

const SHUTDOWN_TIMEOUT_MS = 10_000;
const CRASH_LOG_PATH = path.join(process.cwd(), "frank-crash.log");

function appendCrashLog(label: string, payload: unknown) {
  const serialized =
    typeof payload === "string"
      ? payload
      : JSON.stringify(
          payload,
          (_key, value) => {
            if (value instanceof Error) {
              return {
                name: value.name,
                message: value.message,
                stack: value.stack,
              };
            }
            return value;
          },
          2,
        );

  try {
    fs.appendFileSync(
      CRASH_LOG_PATH,
      `\n[${new Date().toISOString()}] ${label}\n${serialized}\n`,
    );
  } catch {
    // Crash reporting cannot block shutdown when the filesystem is unavailable.
  }
}

let shutdownStarted = false;
let forcedShutdownTimer: ReturnType<typeof setTimeout> | null = null;
let sigintCount = 0;

async function withShutdownTimeout<T>(label: string, task: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`${label} timed out after ${SHUTDOWN_TIMEOUT_MS}ms`));
    }, SHUTDOWN_TIMEOUT_MS);
    timeout.unref?.();

    void task.then(
      (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      (error) => {
        clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

async function gracefulShutdown(signal: string) {
  logInfo("shutdown", "Signal received", {
    signal,
    shutdownStarted,
    sigintCount,
    diagnostics: captureRuntimeDiagnostics(),
  });

  if (shutdownStarted) {
    return;
  }
  shutdownStarted = true;

  scheduleForcedShutdown(signal);

  try {
    await closeResources();
    console.log(chalk.green("Cleanup completed successfully"));
    clearShutdownTimer();
    process.exit(0);
  } catch (error) {
    console.error(chalk.red("Error during cleanup:"), error);
    logWarn("shutdown", "Runtime diagnostics at shutdown failure", captureRuntimeDiagnostics());
    appendCrashLog("shutdown_error", {
      signal,
      error,
      diagnostics: captureRuntimeDiagnostics(),
    });
    clearShutdownTimer();
    process.exit(1);
  }
}

export function installProcessHandlers() {
  process.on("SIGTERM", () => void gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => {
    sigintCount += 1;

    if (sigintCount >= 2) {
      logWarn("shutdown", "Second SIGINT received; forcing exit", {
        sigintCount,
        diagnostics: captureRuntimeDiagnostics(),
      });
      process.exit(1);
    }

    void gracefulShutdown("SIGINT");
  });
  process.on("SIGUSR1", () => void gracefulShutdown("SIGUSR1"));
  process.on("SIGUSR2", () => void gracefulShutdown("SIGUSR2"));
  process.on("uncaughtException", (error) => {
    logError("process", "Uncaught exception", error);
    appendCrashLog("uncaught_exception", {
      error,
      diagnostics: captureRuntimeDiagnostics(),
    });
    void gracefulShutdown("uncaughtException");
  });

  process.on("unhandledRejection", (reason, promise) => {
    logError("process", "Unhandled rejection", reason, { promise });
    appendCrashLog("unhandled_rejection", {
      reason,
      diagnostics: captureRuntimeDiagnostics(),
    });
    if (process.env.FRANK_STRICT_REJECTIONS?.trim().toLowerCase() === "true") {
      void gracefulShutdown("unhandledRejection");
    }
  });
}

function clearShutdownTimer() {
  if (forcedShutdownTimer) clearTimeout(forcedShutdownTimer);
  forcedShutdownTimer = null;
}

function scheduleForcedShutdown(signal: string) {
  forcedShutdownTimer = setTimeout(() => {
    appendCrashLog("shutdown_timeout", {
      signal,
      diagnostics: captureRuntimeDiagnostics(),
      shutdownStarted,
      sigintCount,
    });
    console.error(
      chalk.red(
        `[${signal}] Shutdown exceeded ${SHUTDOWN_TIMEOUT_MS}ms. Forcing exit.`,
      ),
    );
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forcedShutdownTimer.unref?.();

  console.log(
    chalk.yellow(`\n[${signal}] Received shutdown signal. Cleaning up...`),
  );
}

async function closeResources() {
  console.log(chalk.blue("Stopping background maintenance tasks..."));
  stopBackgroundTasks();

  console.log(chalk.blue("Stopping activity updates..."));
  stopActivityUpdates();

  console.log(chalk.blue("Stopping AI processing cleanup..."));
  stopProcessingCleanup();

  stopRuntimeDiagnostics();

  console.log(chalk.blue("Stopping Frank worker..."));
  await withShutdownTimeout("Stopping initiative worker", stopInitiativeWorker());
  await withShutdownTimeout("Stopping Frank worker", stopFrankWorker());
  console.log(chalk.blue("Destroying Discord client..."));
  await client.destroy();

  console.log(chalk.blue("Closing database connection..."));
  await withShutdownTimeout("Closing database connection", sequelize.close());
}
