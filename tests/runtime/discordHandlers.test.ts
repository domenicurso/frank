import { afterEach, expect, spyOn, test } from "bun:test";
import { ChatInputCommandInteraction, Client, Locale, SlashCommandBuilder } from "discord.js";
import { client } from "@/client";
import { dispatchCommand, runDiscordHandler } from "@/runtime/discordHandlers";

afterEach(() => { client.commands.clear(); spyOn(console, "log").mockRestore(); });

function interaction() {
  return new class extends ChatInputCommandInteraction {
    constructor() {
      super(new Client<true>({ intents: [] }), { id: "1", application_id: "2", type: 2,
        token: "test", version: 1, locale: Locale.EnglishUS, data: { id: "3", name: "memory", type: 1 },
        user: { id: "4", username: "dom", discriminator: "0", avatar: null, global_name: null },
        entitlements: [], authorizing_integration_owners: {}, app_permissions: "0", attachment_size_limit: 10485760,
        channel_id: "5", channel: { id: "5", type: 1 } });
    }
  }();
}

test("synchronous throws and rejected event handlers are contained and later work still runs", async () => {
  const logs = spyOn(console, "log").mockImplementation(() => {});
  await expect(runDiscordHandler("sync", () => { throw new Error("sync failure"); })).resolves.toBeUndefined();
  await expect(runDiscordHandler("async", async () => { throw new Error("async failure"); })).resolves.toBeUndefined();
  let ran = false;
  await runDiscordHandler("next", () => { ran = true; });
  expect(ran).toBe(true);
  expect(logs.mock.calls.flat().join("\n")).toContain("async failure");
});

test("an expired error reply cannot escape command dispatch", async () => {
  spyOn(console, "log").mockImplementation(() => {});
  client.commands.set("memory", { name: "Memory", definition: new SlashCommandBuilder().setName("memory"),
    execute: async () => { throw new Error("model timeout"); } });
  const command = interaction();
  const reply = spyOn(command, "reply").mockRejectedValue(new Error("Unknown interaction"));
  await expect(dispatchCommand(command)).resolves.toBeUndefined();
  expect(reply).toHaveBeenCalledTimes(1);
});

test("deferred and completed command failures contain failed edits and follow-ups", async () => {
  spyOn(console, "log").mockImplementation(() => {});
  client.commands.set("memory", { name: "Memory", definition: new SlashCommandBuilder().setName("memory"),
    execute: async () => { throw new Error("model timeout"); } });
  const command = interaction();
  command.deferred = true;
  const edit = spyOn(command, "editReply").mockRejectedValue(new Error("Discord unavailable"));
  const reply = spyOn(command, "reply").mockRejectedValue(new Error("must not reply again"));
  await expect(dispatchCommand(command)).resolves.toBeUndefined();
  expect(edit).toHaveBeenCalledTimes(1);
  expect(reply).not.toHaveBeenCalled();
  command.replied = true;
  const followUp = spyOn(command, "followUp").mockRejectedValue(new Error("Interaction expired"));
  await expect(dispatchCommand(command)).resolves.toBeUndefined();
  expect(followUp).toHaveBeenCalledTimes(1);
});
