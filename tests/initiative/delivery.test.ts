import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

const program = `
    import { mock, setSystemTime } from "bun:test";
    setSystemTime(new Date("2026-12-02T18:00:00Z"));
    const now = Date.now(); const scenario = process.env.FRANK_TEST_SCENARIO;
    const sends = []; let runtime; let generated = 0;
    const channel = { isTextBased: () => true, isSendable: () => true,
      sendTyping: async () => { if (scenario === "interrupted") runtime.lastHumanMessageAt = new Date(now).toISOString(); },
      messages: { fetch: async () => [
        ...(scenario === "debug" ? [{ id: "trace", embeds: [{ footer: { text: "frank:debug:v1" } }] }] : []),
        { id: runtime.visibleMessages.at(-1).id, embeds: [] }
      ] },
      send: async options => { sends.push(options); return { id: "sent" + sends.length, content: options.content, createdAt: new Date() }; } };
    mock.module("@/client", () => ({ client: { isReady: () => true,
      user: { id: "bot", username: "Frank" }, channels: { fetch: async () => channel } } }));
    mock.module("@/configuration/settings", () => ({ isFrankChannelAllowed: async () => true,
      getFrankGuildSettings: async () => ({ maxBurstMessages: 5, allowedMentions: true }) }));
    mock.module("@/memory", () => ({ retrieveProfileMemory: async () => [] }));
    mock.module("@/character/writer", () => ({ createBurstPlanStream: async () => {
      generated++; if (scenario === "provider_error") throw new Error("provider failed");
      return { finalPlan: Promise.resolve({ action: "respond", chunks: [{ text: "<@999> @everyone check the download" }] }) };
    } }));
    mock.module("@/conversation/turnTaking", () => ({ responsePause: () => 0, relevantTypingWait: () => 0 }));
    const { sequelize } = await import(${JSON.stringify(path.join(import.meta.dir, "../../src/database/index.ts"))});
    const { initializeFrankModels, saveChannelRuntime, getChannelRuntime } = await import(${JSON.stringify(path.join(import.meta.dir, "../../src/database/stateStore.ts"))});
    const { conversationSnapshot, conversationRuntime } = await import(${JSON.stringify(path.join(import.meta.dir, "../fixtures/conversation.ts"))});
    const { initiativeContextKey } = await import(${JSON.stringify(path.join(import.meta.dir, "../../src/initiative/policy.ts"))});
    const { InitiativeRecord, saveInitiative, setInitiativeNotifications, setChannelInitiative } = await import(${JSON.stringify(path.join(import.meta.dir, "../../src/initiative/store.ts"))});
    const { deliverInitiative } = await import(${JSON.stringify(path.join(import.meta.dir, "../../src/initiative/delivery.ts"))});
    initializeFrankModels(); await sequelize.sync();
    runtime = conversationRuntime(conversationSnapshot());
    runtime.lastHumanMessageAt = new Date(now - 3600000).toISOString();
    await saveChannelRuntime(runtime);
    const proposal = { action: "follow_up", kind: "requested_reminder", recipientId: "dom", sourceMessageId: "human",
      sourceQuote: "remind me", reason: "download", notify: true, dueAt: new Date(now).toISOString() };
    await saveInitiative({ guildId: "guild", channelId: "channel", sourceId: "human",
      contextKey: scenario === "stale" ? "changed" : initiativeContextKey(runtime.visibleMessages),
      activityAt: new Date(runtime.lastHumanMessageAt), proposal });
    if (scenario === "busy") {
      const { upsertLane } = await import(${JSON.stringify(path.join(import.meta.dir, "../../src/scheduling/store.ts"))});
      await upsertLane({ guildId: "guild", channelId: "channel", laneKey: "author:dom", authorId: "dom",
        status: "generating", activeConcernId: null, activeTurnId: null });
    }
    if (scenario === "disabled") await setChannelInitiative("guild", "channel", false);
    if (scenario === "ignored") {
      const { setUserIgnore } = await import(${JSON.stringify(path.join(import.meta.dir, "../../src/configuration/ignores.ts"))});
      await setUserIgnore("guild", "dom", null);
    }
    if (scenario === "opted_out") await setInitiativeNotifications("guild", "dom", false);
    // Preserve database-backed runtime reads while allowing new activity during the typing pause.
    mock.module("@/database/stateStore", () => ({ getChannelRuntime: async () => runtime,
      saveChannelRuntime: async value => { runtime = value; } }));
    const record = await InitiativeRecord.findOne();
    let error = false;
    try { await deliverInitiative(record, AbortSignal.timeout(5000)); }
    catch { error = true; }
    await deliverInitiative(record, AbortSignal.timeout(5000));
    console.log(JSON.stringify({ sends, generated, error, status: (await record.reload()).status }));
    await sequelize.close();
  `;
async function deliveryProcess(database: string, scenario: string) {
  const child = Bun.spawn([process.execPath, "--eval", program], { env: { ...process.env,
    DATABASE_URL: "", FRANK_DB_PATH: database, FRANK_TEST_SCENARIO: scenario }, stdout: "pipe", stderr: "pipe" });
  const [exit, stdout, stderr] = await Promise.all([child.exited,
    new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (exit !== 0) throw new Error(stderr);
  return z.object({ sends: z.array(z.object({ content: z.string(), allowedMentions: z.object({
    parse: z.array(z.string()), users: z.array(z.string()), repliedUser: z.boolean() }) })),
    generated: z.number(), error: z.boolean(), status: z.string() }).parse(JSON.parse(stdout));
}

test("delivery controls actual Discord mentions, persists sent state, and never repeats a claim", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-delivery-"));
  try {
    const result = await deliveryProcess(path.join(directory, "test.sqlite"), "send");
    expect(result.sends).toEqual([{ content: "<@dom> check the download", allowedMentions: { parse: [], users: ["dom"], repliedUser: false } }]);
    expect(result.generated).toBe(1);
    expect(result.status).toBe("sent");
    const debug = await deliveryProcess(path.join(directory, "debug.sqlite"), "debug");
    expect(debug.sends).toHaveLength(1);
    expect(debug.status).toBe("sent");
  } finally { await rm(directory, { recursive: true }); }
});

test("opt-outs disable notifications while typing interruptions prevent delivery", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frank-delivery-"));
  try {
    const optedOut = await deliveryProcess(path.join(directory, "opt.sqlite"), "opted_out");
    expect(optedOut.sends[0]?.allowedMentions.users).toEqual([]);
    expect(optedOut.sends[0]?.content).toBe("check the download");
    const changed = await deliveryProcess(path.join(directory, "changed.sqlite"), "stale");
    expect(changed.generated).toBe(1);
    expect(changed.sends).toHaveLength(1);
    for (const scenario of [ "disabled", "ignored", "busy", "interrupted", "provider_error"]) {
      const result = await deliveryProcess(path.join(directory, scenario + ".sqlite"), scenario);
      expect(result.sends).toHaveLength(0);
      if (scenario === "busy") expect(result.status).toBe("planned");
      expect(result.generated).toBe(["disabled", "ignored", "busy"].includes(scenario) ? 0 : 1);
    }
  } finally { await rm(directory, { recursive: true }); }
});
