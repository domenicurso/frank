import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

async function attemptProcess(database: string, body: string): Promise<unknown> {
  const program = `
    import {setSystemTime} from "bun:test";
    import {sequelize} from "@/database";
    import {reserveCompaction,finishCompaction} from "@/conversation/history/compactionAttempts";
    await sequelize.sync();
    const scope={guildId:"guild",channelId:"channel"};
    ${body}
    await sequelize.close();
  `;
  const child = Bun.spawn([process.execPath, "--eval", program], { cwd: path.join(import.meta.dir, "../../.."),
    env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: database }, stdout: "pipe", stderr: "pipe" });
  const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (exit) throw new Error(stderr);
  return JSON.parse(stdout);
}

test("a failed or interrupted compaction remains reserved across restarts and becomes eligible after fifteen minutes", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-compaction-attempt-"));
  const database = path.join(dir, "test.sqlite");
  try {
    expect(await attemptProcess(database, `
      console.log(JSON.stringify(Boolean(await reserveCompaction(scope))));
    `)).toBe(true);
    const result = z.object({ immediate: z.boolean(), later: z.boolean(), otherChannel: z.boolean(), otherGuild: z.boolean() })
      .parse(await attemptProcess(database, `
      const immediate=Boolean(await reserveCompaction(scope));
      const otherChannel=Boolean(await reserveCompaction({...scope,channelId:"other"}));
      const otherGuild=Boolean(await reserveCompaction({...scope,guildId:"other"}));
      setSystemTime(new Date(Date.now()+15*60000+1000));
      console.log(JSON.stringify({immediate,later:Boolean(await reserveCompaction(scope)),otherChannel,otherGuild}));
    `));
    expect(result).toEqual({ immediate: false, later: true, otherChannel: true, otherGuild: true });
  } finally { await rm(dir, { recursive: true }); }
});

test("successful compaction permits incremental progress after a minute, and an old completion cannot unlock a newer attempt", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "frank-compaction-attempt-"));
  try {
    const result = z.object({ immediate: z.boolean(), later: z.boolean(), staleUnlock: z.boolean() })
      .parse(await attemptProcess(path.join(dir, "test.sqlite"), `
      const first=await reserveCompaction(scope);
      await finishCompaction(scope,first);
      const immediate=Boolean(await reserveCompaction(scope));
      setSystemTime(new Date(Date.now()+61000));
      const second=await reserveCompaction(scope);
      await finishCompaction(scope,first);
      setSystemTime(new Date(Date.now()+61000));
      console.log(JSON.stringify({immediate,later:Boolean(second),staleUnlock:Boolean(await reserveCompaction(scope))}));
    `));
    expect(result).toEqual({ immediate: false, later: true, staleUnlock: false });
  } finally { await rm(dir, { recursive: true }); }
});
