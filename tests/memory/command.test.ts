import { afterEach, expect, spyOn, test } from "bun:test";
import { ChatInputCommandInteraction, Client, Locale } from "discord.js";
import * as store from "@/database/stateStore";
import * as memory from "@/memory";
import { runMemoryCommand } from "@/memory/command";

store.initializeFrankModels();
afterEach(() => {
  spyOn(store, "upsertMemoryEvidence").mockRestore();
  spyOn(store, "appendFrankEvent").mockRestore();
  spyOn(memory, "refreshSubjectProfile").mockRestore();
});

function insertInteraction(content: string) {
  const user = { id: "4", username: "dom", discriminator: "0", avatar: null, global_name: null };
  return new class extends ChatInputCommandInteraction {
    constructor() {
      super(new Client<true>({ intents: [] }), { id: "1", application_id: "2", type: 2, guild_id: "6",
        token: "test", version: 1, locale: Locale.EnglishUS,
        data: { id: "3", name: "memory", type: 1, resolved: { users: { "4": user } },
          options: [{ type: 1, name: "insert", options: [
            { type: 6, name: "user", value: "4" }, { type: 3, name: "content", value: content },
          ] }] }, user, entitlements: [], authorizing_integration_owners: {}, app_permissions: "0",
        attachment_size_limit: 10485760, channel_id: "5", channel: { id: "5", type: 0 } });
    }
  }();
}

test("insert saves pinned evidence for the selected user, audits it, and refreshes their profile", async () => {
  const save = spyOn(store, "upsertMemoryEvidence").mockResolvedValue({
    record: store.FrankMemoryEvidenceRecord.build({ id: 42 }), changed: true,
  });
  const audit = spyOn(store, "appendFrankEvent").mockResolvedValue("event");
  const refresh = spyOn(memory, "refreshSubjectProfile").mockResolvedValue(null);
  const response = await runMemoryCommand(insertInteraction("  likes fortnite  "));
  expect(save.mock.calls[0]?.[0]).toMatchObject({ guildId: "6", subjectId: "4", subjectType: "user",
    content: "likes fortnite", key: "manual:1", pinned: true, suppressed: false });
  expect(audit.mock.calls[0]?.[0]).toMatchObject({ evidenceId: "42", eventKey: "memory_inserted:1" });
  expect(refresh).toHaveBeenCalledWith("6", "user", "4", { displayName: "dom" });
  expect(JSON.stringify(response)).toContain("Memory Inserted");
});

test("blank content is rejected without modifying memory", async () => {
  const save = spyOn(store, "upsertMemoryEvidence");
  const response = await runMemoryCommand(insertInteraction("   "));
  expect(save).not.toHaveBeenCalled();
  expect(JSON.stringify(response)).toContain("Invalid Memory");
});

test("failed persistence does not claim success or start profile synthesis", async () => {
  spyOn(store, "upsertMemoryEvidence").mockRejectedValue(new Error("database unavailable"));
  const refresh = spyOn(memory, "refreshSubjectProfile").mockResolvedValue(null);
  await expect(runMemoryCommand(insertInteraction("likes fortnite"))).rejects.toThrow("database unavailable");
  expect(refresh).not.toHaveBeenCalled();
});
