import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { ignoreExpiry } from "@/configuration/ignores";

test("durations accept seconds through weeks and omission means indefinite", () => {
  expect(ignoreExpiry(null, 1000)).toBeNull();
  expect(ignoreExpiry("30m", 1000)?.getTime()).toBe(1_801_000);
  expect(ignoreExpiry(" 2H ", 1000)?.getTime()).toBe(7_201_000);
  expect(ignoreExpiry("7d", 1000)?.getTime()).toBe(604_801_000);
  expect(ignoreExpiry("1w", 1000)?.getTime()).toBe(604_801_000);
  expect(ignoreExpiry("5s", 1000)?.getTime()).toBe(6000);
  for (const invalid of ["", "0m", "-2h", "1.5h", "tomorrow", "999999999999999999w"]) {
    expect(() => ignoreExpiry(invalid, 1000)).toThrow(RangeError);
  }
});

async function databaseProcess(database: string, code: string): Promise<string> {
  const program = `
    import { sequelize } from ${JSON.stringify(path.join(import.meta.dir, "../../src/database/index.ts"))};
    import { setUserIgnore, removeUserIgnore, isUserIgnored, listUserIgnores } from ${JSON.stringify(path.join(import.meta.dir, "../../src/configuration/ignores.ts"))};
    await sequelize.sync();
    ${code}
    await sequelize.close();
  `;
  const child = Bun.spawn([process.execPath, "--eval", program], {
    env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: database }, stdout: "pipe", stderr: "pipe",
  });
  const [exit, stdout, stderr] = await Promise.all([child.exited,
    new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (exit !== 0) throw new Error(stderr);
  return stdout;
}

test("ignores persist across processes, stay guild-scoped, expire, update, and can be removed", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-ignore-"));
  const database = path.join(directory, "test.sqlite");
  try {
    await databaseProcess(database, `
      await setUserIgnore("one", "forever", null);
      await setUserIgnore("one", "temporary", new Date(Date.now() + 60000));
      await setUserIgnore("one", "expired", new Date(Date.now() - 1));
    `);
    const result = z.object({ forever: z.boolean(), temporary: z.boolean(), expired: z.boolean(),
      otherGuild: z.boolean(), active: z.array(z.string()), updated: z.boolean(), removed: z.boolean() })
      .parse(JSON.parse(await databaseProcess(database, `
        const result = {
          forever: await isUserIgnored("one", "forever"),
          temporary: await isUserIgnored("one", "temporary"),
          expired: await isUserIgnored("one", "expired"),
          otherGuild: await isUserIgnored("two", "forever"),
          active: (await listUserIgnores("one")).map(row => row.userId),
        };
        await setUserIgnore("one", "temporary", new Date(Date.now() - 1));
        await removeUserIgnore("one", "forever");
        console.log(JSON.stringify({ ...result, updated: await isUserIgnored("one", "temporary"),
          removed: await isUserIgnored("one", "forever") }));
      `)));
    expect(result).toEqual({ forever: true, temporary: true, expired: false, otherGuild: false,
      active: ["forever", "temporary"], updated: false, removed: false });
  } finally { await rm(directory, { recursive: true }); }
});
