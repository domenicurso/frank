import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function sqliteStoragePath(environment: NodeJS.ProcessEnv): string {
  return environment.FRANK_DB_PATH || "database.sqlite";
}

export function prepareSqliteStorage(environment: NodeJS.ProcessEnv): string {
  const path = sqliteStoragePath(environment);
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  return path;
}
