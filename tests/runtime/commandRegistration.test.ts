import { expect, mock, test } from "bun:test";
import { Routes, SlashCommandBuilder } from "discord.js";
import { synchronizeCommands } from "@/runtime/commandRegistration";

const definitions = [new SlashCommandBuilder().setName("frank").setDescription("Settings").toJSON()];

test("registration uses one global copy and removes overlapping and retired guild commands", async () => {
  const get = mock(async (route: string) => route === Routes.applicationCommands("app") ? [{ id: "global", name: "frank", description: "Old" }] : [
    { id: "duplicate", name: "frank", description: "Old" }, { id: "retired", name: "cooldown", description: "Unused" },
    { id: "unrelated", name: "guild-only", description: "Keep" }, { id: "context", name: "frank", type: 2 },
  ]);
  const put = mock(async () => []);
  const remove = mock(async (_route: string) => undefined);
  const result = await synchronizeCommands({ get, put, delete: remove }, { applicationId: "app", guildIds: ["guild"], definitions });
  expect(result).toEqual({ changed: true, duplicatesRemoved: 2, globalCommands: 1 });
  expect(put).toHaveBeenCalledWith(Routes.applicationCommands("app"), { body: definitions });
  expect(remove.mock.calls).toEqual([[Routes.applicationGuildCommand("app", "guild", "duplicate")],
    [Routes.applicationGuildCommand("app", "guild", "retired")]]);
});

test("an already synchronized registry needs no global update and empty loading never deletes commands", async () => {
  const get = mock(async () => [{ ...definitions[0], id: "existing" }]);
  const put = mock(async () => []);
  const remove = mock(async (_route: string) => undefined);
  expect((await synchronizeCommands({ get, put, delete: remove }, { applicationId: "app", guildIds: [], definitions })).changed).toBe(false);
  expect(put).not.toHaveBeenCalled();
  await expect(synchronizeCommands({ get, put, delete: remove }, { applicationId: "app", guildIds: [], definitions: [] })).rejects.toThrow("No commands loaded");
});

test("a failed global update leaves the working guild commands intact", async () => {
  const get = mock(async () => []);
  const put = mock(async () => { throw new Error("Discord unavailable"); });
  const remove = mock(async (_route: string) => undefined);
  await expect(synchronizeCommands({ get, put, delete: remove }, { applicationId: "app", guildIds: ["guild"], definitions })).rejects.toThrow();
  expect(remove).not.toHaveBeenCalled();
});

test("Discord omitting required:false on optional arguments does not trigger a redundant deployment", async () => {
  const command = new SlashCommandBuilder().setName("ping").setDescription("Ping")
    .addBooleanOption(option => option.setName("private").setDescription("Private reply").setRequired(false)).toJSON();
  const actual = { ...command, id: "ping", options: command.options?.map(({ required: _required, ...option }) => option) };
  const get = mock(async () => [actual]);
  const put = mock(async () => []);
  const remove = mock(async (_route: string) => undefined);
  const result = await synchronizeCommands({ get, put, delete: remove }, { applicationId: "app", guildIds: [], definitions: [command] });
  expect(result.changed).toBe(false);
  expect(put).not.toHaveBeenCalled();
});
