import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

async function runMemoryProcess(database: string, body: string): Promise<string> {
  const program = `
    import { sequelize } from ${JSON.stringify(path.join(import.meta.dir, "../../src/database/index.ts"))};
    import { initializeFrankModels, saveChannelRuntime, listMemoryEvidence } from ${JSON.stringify(path.join(import.meta.dir, "../../src/database/stateStore.ts"))};
    import { learnSelfMemoryFromChannel, retrieveSelfMemory } from ${JSON.stringify(path.join(import.meta.dir, "../../src/memory/self.ts"))};
    import { retrieveProfileMemory } from ${JSON.stringify(path.join(import.meta.dir, "../../src/memory/retrieval.ts"))};
    import { conversationSnapshot, conversationRuntime, conversationMessage } from ${JSON.stringify(path.join(import.meta.dir, "../fixtures/conversation.ts"))};
    import { client } from ${JSON.stringify(path.join(import.meta.dir, "../../src/client.ts"))};
    initializeFrankModels(); await sequelize.sync();
    const identity = { id: "frank", displayName: "Frank" };
    ${body}
    await sequelize.close();
  `;
  const child = Bun.spawn([process.execPath, "--eval", program], {
    env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: database, OPENROUTER_API_KEY: "test-key" },
    stdout: "pipe", stderr: "pipe",
  });
  const [exit, stdout, stderr] = await Promise.all([child.exited,
    new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (exit !== 0) throw new Error(stderr);
  return stdout;
}

test("Frank learns from sent messages, persists his profile, and retrieves it without confusing it with the speaker", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-self-memory-"));
  const database = path.join(directory, "test.sqlite");
  try {
    await runMemoryProcess(database, `
      const snapshot = conversationSnapshot();
      snapshot.visibleMessages = [conversationMessage({ id: "own", authorId: "frank", fromBot: true,
        content: "i like the celtics", createdAt: "2026-12-02T22:00:00Z" })];
      await saveChannelRuntime(conversationRuntime(snapshot));
      globalThis.fetch = Object.assign(async () => Response.json({ id: "reply", model: "test",
        choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify({ items: [{ key: "celtics",
          category: "preferences", content: "Frank supports the Celtics", sourceMessageIds: ["own"] }] }) }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }), { preconnect: fetch.preconnect });
      await learnSelfMemoryFromChannel({ guildId: "guild", channelId: "channel", identity });
    `);
    const output = await runMemoryProcess(database, `
      Object.assign(client, { user: identity });
      const evidence = await listMemoryEvidence("guild", "user", "frank");
      const memory = await retrieveProfileMemory("guild", [], { focusUserId: "dom" });
      const otherGuild = await retrieveSelfMemory("other-guild", identity);
      console.log(JSON.stringify({ keys: evidence.map(item => item.memoryKey), memory, otherGuild }));
    `);
    const result = z.object({ keys: z.array(z.string()), memory: z.array(z.object({ subject: z.string(), summary: z.string() })),
      otherGuild: z.array(z.unknown()) }).parse(JSON.parse(output));
    expect(result.keys).toContain("celtics");
    expect(result.memory[0]?.subject).toContain("Frank's own remembered views");
    expect(result.memory[0]?.summary).toContain("Frank supports the Celtics");
    expect(result.memory[0]?.summary).not.toContain("AI Discord bot");
    expect(result.otherGuild).toEqual([]);
  } finally { await rm(directory, { recursive: true }); }
});
