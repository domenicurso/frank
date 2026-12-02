import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

async function databaseProcess(database: string, code: string) {
  const program = `
    import { sequelize } from ${JSON.stringify(path.join(import.meta.dir, "../../src/database/index.ts"))};
    import { InitiativeRecord, saveInitiative, claimInitiative, setInitiativeNotifications,
      isNotificationOptedOut, setChannelInitiative, channelInitiativeEnabled } from
      ${JSON.stringify(path.join(import.meta.dir, "../../src/initiative/store.ts"))};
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

test("follow-ups survive restart, deduplicate, claim once, and persist scoped notification and channel controls", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-initiative-"));
  const database = path.join(directory, "test.sqlite");
  try {
    await databaseProcess(database, `
      const options = { guildId: "one", channelId: "channel", sourceId: "source", contextKey: "context",
        activityAt: new Date(), proposal: { action: "follow_up", kind: "follow_up", recipientId: "person",
          sourceMessageId: "source", sourceQuote: "the plan", reason: "check the plan", notify: false,
          dueAt: new Date(Date.now() + 3600000).toISOString() } };
      await saveInitiative(options); await saveInitiative(options);
      await setInitiativeNotifications("one", "person", false);
      await setChannelInitiative("one", "channel", false);
    `);
    const schema = z.object({ count: z.number(), status: z.string(), claims: z.array(z.boolean()),
      optedOut: z.boolean(), otherGuild: z.boolean(), channel: z.boolean(), otherChannel: z.boolean() });
    const result = schema.parse(JSON.parse(await databaseProcess(database, `
      const record = await InitiativeRecord.findOne();
      const claims = await Promise.all([claimInitiative(record.id), claimInitiative(record.id)]);
      console.log(JSON.stringify({ count: await InitiativeRecord.count(), status: (await record.reload()).status,
        claims, optedOut: await isNotificationOptedOut("one", "person"),
        otherGuild: await isNotificationOptedOut("two", "person"), channel: await channelInitiativeEnabled("one", "channel"),
        otherChannel: await channelInitiativeEnabled("one", "other") }));
    `)));
    expect(result.count).toBe(1);
    expect(result.status).toBe("claimed");
    expect(result.claims.filter(Boolean)).toHaveLength(1);
    expect(result).toMatchObject({ optedOut: true, otherGuild: false, channel: false, otherChannel: true });
  } finally { await rm(directory, { recursive: true }); }
});
