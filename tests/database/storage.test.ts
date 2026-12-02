import { expect, test } from "bun:test";
import { mkdtempSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareSqliteStorage, sqliteStoragePath } from "@/database/storage";

test("SQLite uses the configured persistent path and creates its parent directory", () => {
  const root = mkdtempSync(join(tmpdir(), "frank-storage-"));
  try {
    const path = join(root, "data", "database.sqlite");
    expect(prepareSqliteStorage({ FRANK_DB_PATH: path })).toBe(path);
    expect(existsSync(join(root, "data"))).toBe(true);
    expect(sqliteStoragePath({})).toBe("database.sqlite");
    expect(prepareSqliteStorage({ FRANK_DB_PATH: ":memory:" })).toBe(":memory:");
  } finally { rmSync(root, { recursive: true, force: true }); }
});
