import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

async function memoryProcess(database: string, body: string) {
  const program = `
    import { spyOn } from "bun:test";
    import { sequelize } from "@/database";
    import { initializeFrankModels, listMemoryEvidence, getMemoryProfile, FrankMemoryProfileRecord } from "@/database/stateStore";
    import { applyMemoryProposal } from "@/memory/agentStore";
    import { extractMemoryWithModel } from "@/memory/extractionModel";
    import { refreshSubjectProfile } from "@/memory/profiles";
    import { unseenMemoryMessages, checkpointMemory } from "@/memory/checkpoint";
    import { conversationMessage } from "@tests/fixtures/conversation";
    initializeFrankModels(); await sequelize.sync();
    const message = conversationMessage({ content: "Sam starts a new job monday",
      mentionedUsers: [{ id: "sam", username: "sammy", displayName: "Sam" }] });
    const proposal = { personId: "sam", key: "job", category: "recent_arc", action: "remember",
      content: "Dom says Sam starts a new job Monday", sourceMessageIds: [message.id] };
    ${body}
    await sequelize.close();
  `;
  const child = Bun.spawn([process.execPath, "--eval", program], { cwd: path.join(import.meta.dir, "../.."),
    env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: database, OPENROUTER_API_KEY: "test-key" }, stdout: "pipe", stderr: "pipe" });
  const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (exit !== 0) throw new Error(stderr);
  return JSON.parse(stdout.trim().split("\n").at(-1) ?? "") as unknown;
}

test("agent recalls before writing and incremental checkpoints survive restart and permit edits", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-memory-agent-"));
  const database = path.join(directory, "test.sqlite");
  try {
    const first = z.object({ calls: z.number(), staged: z.number(), profile: z.string() }).parse(await memoryProcess(database, `
      let calls = 0;
      globalThis.fetch = Object.assign(async () => {
        calls++;
        const tool = calls === 1 ? { name: "recall_person", arguments: JSON.stringify({ personId: "sam" }) }
          : { name: "propose_memory", arguments: JSON.stringify(proposal) };
        const message = calls < 3 ? { role: "assistant", content: null,
          tool_calls: [{ id: "call-" + calls, type: "function", function: tool }] } : { role: "assistant", content: "done" };
        return Response.json({ id: "response", model: "test", choices: [{ index: 0, message,
          finish_reason: calls < 3 ? "tool_calls" : "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
      }, { preconnect: fetch.preconnect });
      const staged = await extractMemoryWithModel("guild", [message]);
      for (const item of staged?.memories ?? []) await applyMemoryProposal("guild", item, [message]);
      const profile = await refreshSubjectProfile("guild", "user", "sam", { displayName: "Sam" });
      await checkpointMemory("guild", "channel", [message]);
      console.log(JSON.stringify({ calls, staged: staged?.memories.length ?? 0, profile: profile.profile.recent_arc.join() }));
    `));
    expect(first).toEqual({ calls: 3, staged: 1, profile: "Dom says Sam starts a new job Monday" });
    const restart = z.object({ unseen: z.number(), edited: z.number(), count: z.number() }).parse(await memoryProcess(database, `
      const unseen = await unseenMemoryMessages("guild", "channel", [message]);
      const edited = await unseenMemoryMessages("guild", "channel", [{ ...message, content: "different job" }]);
      console.log(JSON.stringify({ unseen: unseen.length, edited: edited.length,
        count: (await listMemoryEvidence("guild", "user", "sam")).length }));
    `));
    expect(restart).toEqual({ unseen: 0, edited: 1, count: 1 });
  } finally { await rm(directory, { recursive: true }); }
});

test("pinned, forgotten, and newer memories resist agent overwrites and retired facts disappear from profiles", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-memory-agent-"));
  try {
    const result = z.object({ protectedCount: z.number(), retired: z.boolean(), profile: z.array(z.string()),
      otherGuild: z.number(), otherPerson: z.number() }).parse(await memoryProcess(path.join(directory, "test.sqlite"), `
      await applyMemoryProposal("guild", proposal, [message]);
      const record = (await listMemoryEvidence("guild", "user", "sam"))[0];
      let protectedCount = 0;
      for (const change of [{ pinned: true }, { pinned: false, suppressed: true },
        { suppressed: false, lastObservedAt: new Date(Date.now() + 86400_000) }]) {
        await record.update(change);
        if (!await applyMemoryProposal("guild", { ...proposal, content: "overwrite" }, [message])) protectedCount++;
      }
      await record.update({ lastObservedAt: new Date(0) });
      await applyMemoryProposal("guild", { ...proposal, action: "retire" }, [message]);
      const profile = await refreshSubjectProfile("guild", "user", "sam");
      console.log(JSON.stringify({ protectedCount, retired: (await record.reload()).suppressed,
        profile: profile.profile.recent_arc, otherGuild: (await listMemoryEvidence("other", "user", "sam")).length,
        otherPerson: (await listMemoryEvidence("guild", "user", "dom")).length }));
    `));
    expect(result).toEqual({ protectedCount: 3, retired: true, profile: [], otherGuild: 0, otherPerson: 0 });
  } finally { await rm(directory, { recursive: true }); }
});


test("an agent profile failure rolls back its evidence instead of leaving an unretrievable memory", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-memory-agent-"));
  try {
    const result = z.object({ failed: z.boolean(), count: z.number() }).parse(await memoryProcess(path.join(directory, "test.sqlite"), `
      const save = spyOn(FrankMemoryProfileRecord, "upsert").mockRejectedValue(new Error("profile unavailable"));
      let failed = false;
      try { await applyMemoryProposal("guild", proposal, [message]); } catch { failed = true; }
      save.mockRestore();
      console.log(JSON.stringify({ failed, count: (await listMemoryEvidence("guild", "user", "sam")).length }));
    `));
    expect(result).toEqual({ failed: true, count: 0 });
  } finally { await rm(directory, { recursive: true }); }
});
