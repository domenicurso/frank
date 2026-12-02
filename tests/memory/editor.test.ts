import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

async function runEditorProcess(database: string, code: string) {
  const program = `
    import { spyOn } from "bun:test";
    import { sequelize } from "@/database";
    import { initializeFrankModels, FrankMemoryEvidenceRecord, FrankMemoryProfileRecord, FrankEventRecord,
      getMemoryProfile } from "@/database/stateStore";
    import { editMemory } from "@/memory/browser/edit";
    initializeFrankModels(); await sequelize.sync();
    const scope = { guildId: "one", target: "person", displayName: "dom", editorId: "admin" };
    ${code}
    await sequelize.close();
  `;
  const child = Bun.spawn([process.execPath, "--eval", program], { cwd: path.join(import.meta.dir, "../.."),
    env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: database, OPENROUTER_API_KEY: "" }, stdout: "pipe", stderr: "pipe" });
  const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (exit !== 0) throw new Error(stderr);
  return stdout;
}

test("memory edits persist, audit changes, refresh profiles, support undoing forget, and reject cross-server or cross-person ids", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-memory-editor-"));
  try {
    const result = z.object({ rejected: z.number(), content: z.string(), pinned: z.boolean(), hidden: z.boolean(),
      emptySummary: z.string(), restoredSummary: z.string(), audit: z.number() }).parse(JSON.parse(await runEditorProcess(path.join(directory, "test.sqlite"), `
      const id = await editMemory(scope, { action: "add", content: "  likes fortnite  " });
      let rejected = 0;
      for (const invalidScope of [{ ...scope, guildId: "two" }, { ...scope, target: "other" }]) {
        try { await editMemory(invalidScope, { action: "edit", id, content: "wrong" }); } catch { rejected++; }
      }
      try { await editMemory(scope, { action: "add", content: "   " }); } catch { rejected++; }
      await editMemory(scope, { action: "edit", id, content: "prefers the celtics" });
      await editMemory(scope, { action: "unpin", id });
      await editMemory(scope, { action: "hide", id });
      const empty = await getMemoryProfile("one", "user", "person");
      await editMemory(scope, { action: "restore", id });
      const record = await FrankMemoryEvidenceRecord.findByPk(id);
      const restored = await getMemoryProfile("one", "user", "person");
      console.log(JSON.stringify({ rejected, content: record.content, pinned: record.pinned, hidden: record.suppressed,
        emptySummary: empty.summary, restoredSummary: restored.summary, audit: await FrankEventRecord.count() }));
    `)));
    expect(result).toMatchObject({ rejected: 3, content: "prefers the celtics", pinned: false, hidden: false, audit: 5 });
    expect(result.emptySummary).not.toContain("celtics");
    expect(result.restoredSummary).toContain("celtics");
  } finally { await rm(directory, { recursive: true }); }
});

test("profile persistence failures roll back the memory edit and audit together", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-memory-editor-"));
  try {
    const result = z.object({ failed: z.boolean(), content: z.string(), audit: z.number() }).parse(JSON.parse(await runEditorProcess(path.join(directory, "test.sqlite"), `
      const id = await editMemory(scope, { action: "add", content: "original" });
      const save = spyOn(FrankMemoryProfileRecord, "upsert").mockRejectedValue(new Error("profile write failed"));
      let failed = false;
      try { await editMemory(scope, { action: "edit", id, content: "must roll back" }); } catch { failed = true; }
      save.mockRestore();
      console.log(JSON.stringify({ failed, content: (await FrankMemoryEvidenceRecord.findByPk(id)).content,
        audit: await FrankEventRecord.count() }));
    `)));
    expect(result).toEqual({ failed: true, content: "original", audit: 1 });
  } finally { await rm(directory, { recursive: true }); }
});

test("restoring a forgotten entry cannot introduce a conflicting active version of the same memory", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-memory-editor-"));
  try {
    const result = z.object({ rejected: z.boolean(), hidden: z.boolean() }).parse(JSON.parse(await runEditorProcess(path.join(directory, "test.sqlite"), `
      const id = await editMemory(scope, { action: "add", content: "old version" });
      await editMemory(scope, { action: "hide", id });
      const original = await FrankMemoryEvidenceRecord.findByPk(id);
      await FrankMemoryEvidenceRecord.create({ guildId: "one", subjectType: "user", subjectId: "person", category: "identity",
        memoryKey: original.memoryKey, content: "new version", pinned: false, suppressed: false, confidence: 1,
        salience: 1, sourceEventId: null, lastObservedAt: new Date() });
      let rejected = false;
      try { await editMemory(scope, { action: "restore", id }); } catch { rejected = true; }
      console.log(JSON.stringify({ rejected, hidden: (await FrankMemoryEvidenceRecord.findByPk(id)).suppressed }));
    `)));
    expect(result).toEqual({ rejected: true, hidden: true });
  } finally { await rm(directory, { recursive: true }); }
});
