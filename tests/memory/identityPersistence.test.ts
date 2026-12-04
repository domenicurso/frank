import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

async function identityProcess(database: string, body: string) {
  const program = `
    import { sequelize } from "@/database";
    import { initializeFrankModels, upsertMemoryEvidence } from "@/database/stateStore";
    import { observePerson, editPersonNames, getPerson, listPeople, addLearnedAlias } from "@/memory/identity/store";
    import { memoryDirectory } from "@/memory/identity/directory";
    import { groundedMemory } from "@/memory/agentPolicy";
    import { recallMemory } from "@/memory/recall";
    import { retrieveProfileMemory } from "@/memory/retrieval";
    import { conversationMessage } from "@tests/fixtures/conversation";
    initializeFrankModels(); await sequelize.sync();
    ${body}
    await sequelize.close();
  `;
  const child = Bun.spawn([process.execPath, "--eval", program], { cwd: path.join(import.meta.dir, "../.."),
    env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: database, OPENROUTER_API_KEY: "" }, stdout: "pipe", stderr: "pipe" });
  const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (exit !== 0) throw new Error(stderr);
  return JSON.parse(stdout) as unknown;
}

test("names persist independently, link third-person memories, resist stale Discord names, and respect removed aliases", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-identity-"));
  const database = path.join(directory, "test.sqlite");
  try {
    await identityProcess(database, `
      await observePerson("guild", { id: "celts-id", username: "celts", displayName: "Mechanical", seenAt: "2026-12-03T18:00:00Z" });
      await editPersonNames("guild", "celts-id", { preferredName: "Daniyal", aliases: ["Dani"] });
      await addLearnedAlias("guild", "celts-id", { name: "Dan", sourceMessageId: "intro" });
      await editPersonNames("guild", "celts-id", { preferredName: "Daniyal", aliases: ["Dani"] });
      await addLearnedAlias("guild", "celts-id", { name: "Dan", sourceMessageId: "old-intro" });
      await observePerson("guild", { id: "celts-id", username: "old-name", displayName: "Old", seenAt: "2026-12-01T18:00:00Z" });
      console.log("{}");
    `);
    const result = z.object({ preferred: z.string(), username: z.string(), aliases: z.array(z.string()),
      target: z.string(), otherGuild: z.number(), context: z.string() }).parse(await identityProcess(database, `
      const person = await getPerson("guild", "celts-id");
      const message = conversationMessage({ content: "daniyal starts work monday" });
      const people = await memoryDirectory("guild", [message]);
      const grounded = groundedMemory({ personId: "celts-id", key: "job", category: "recent_arc", action: "remember",
        content: "Dom says Daniyal starts work Monday", sourceMessageIds: [message.id] }, [message], people);
      const context = await retrieveProfileMemory("guild", [message], { focusUserId: "dom" });
      console.log(JSON.stringify({ preferred: person.preferredName, username: person.username, aliases: person.aliases,
        target: grounded?.person.id, otherGuild: (await listPeople("other")).length, context: JSON.stringify(context) }));
    `));
    expect(result).toMatchObject({ preferred: "Daniyal", username: "celts", aliases: ["Dani"], target: "celts-id", otherGuild: 0 });
    expect(result.context).toContain("Daniyal");
  } finally { await rm(directory, { recursive: true }); }
});

test("recall finds older facts outside the small profile while filtering forgotten and cross-server evidence", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-recall-"));
  try {
    const result = z.array(z.object({ content: z.string(), source: z.string(), observedAt: z.string() })).parse(
      await identityProcess(path.join(directory, "test.sqlite"), `
        const base = { guildId: "guild", subjectType: "user", subjectId: "person", category: "projects", confidence: 1,
          salience: 1, pinned: false, suppressed: false, sourceEventId: "original-message", lastObservedAt: "2026-01-01T12:00:00Z" };
        await upsertMemoryEvidence({ ...base, key: "old-project", content: "Building a chess engine" });
        await upsertMemoryEvidence({ ...base, key: "hidden", content: "Old chess claim", suppressed: true });
        await upsertMemoryEvidence({ ...base, guildId: "other", key: "private", content: "Another server chess fact" });
        console.log(JSON.stringify(await recallMemory("guild", { query: "chess", personId: "person" })));
      `));
    expect(result).toEqual([{ content: "Building a chess engine", source: "original-message", observedAt: "2026-01-01T12:00:00.000Z" }]);
  } finally { await rm(directory, { recursive: true }); }
});
