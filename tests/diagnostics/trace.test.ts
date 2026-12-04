import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

test("debug settings persist, route selected traces, and leave normal turns untouched when disabled", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-trace-test-"));
  try {
    const program = `
      import { sequelize } from "@/database";
      import { client } from "@/client";
      import { emitTrace } from "@/diagnostics/trace";
      import { updateTraceSettings, getTraceSettings } from "@/diagnostics/traceSettings";
      await sequelize.sync();
      const sends = [];
      client.isReady = () => true;
      client.channels.fetch = async id => ({ guildId: "guild", isTextBased: () => true, isSendable: () => true,
        send: async message => { sends.push({ channel: id, title: message.embeds[0].data.title }); } });
      const context = { guildId: "guild", channelId: "source", phase: "writer" };
      const wait = () => Bun.sleep(50);
      emitTrace(context, { kind: "output", label: "disabled", data: "no" }); await wait();
      await updateTraceSettings("guild", { enabled: true, destination: "123456789012345678", inputs: false });
      emitTrace(context, { kind: "input", label: "hidden-input", data: "no" });
      emitTrace(context, { kind: "tool_call", label: "recall_memory", data: { query: "chess" } }); await wait();
      await updateTraceSettings("guild", { destination: null });
      emitTrace(context, { kind: "output", label: "raw-output", data: "yes" }); await wait();
      await updateTraceSettings("guild", { tools: false });
      emitTrace(context, { kind: "tool_result", label: "hidden-tool", data: "no" }); await wait();
      console.log(JSON.stringify({ sends, settings: await getTraceSettings("guild") }));
      await sequelize.close();
    `;
    const child = Bun.spawn([process.execPath, "--eval", program], { cwd: path.join(import.meta.dir, "../.."),
      env: { ...process.env, DATABASE_URL: "", FRANK_DB_PATH: path.join(directory, "test.sqlite") }, stdout: "pipe", stderr: "pipe" });
    const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
    if (exit !== 0) throw new Error(stderr);
    const result = z.object({ sends: z.array(z.object({ channel: z.string(), title: z.string() })),
      settings: z.object({ enabled: z.boolean(), destination: z.string().nullable(), tools: z.boolean() }) }).parse(JSON.parse(stdout));
    expect(result.sends).toEqual([{ channel: "123456789012345678", title: "writer · recall_memory" },
      { channel: "source", title: "writer · raw-output" }]);
    expect(result.settings).toEqual({ enabled: true, destination: null, tools: false });
  } finally { await rm(directory, { recursive: true }); }
});
