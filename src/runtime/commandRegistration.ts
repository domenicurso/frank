import { isDeepStrictEqual } from "node:util";
import { Routes, SlashCommandBuilder, type REST } from "discord.js";
import { z } from "zod";

type ComparableOption = { type: number; name: string; description?: string; required: boolean; options?: ComparableOption[] };
const optionSchema: z.ZodType<ComparableOption, z.ZodTypeDef, unknown> = z.lazy(() => z.object({
  type: z.number().int(), name: z.string(), description: z.string().optional(),
  required: z.boolean().default(false), options: z.array(optionSchema).optional(),
}).passthrough());

const commandSchema = z.object({ id: z.string().optional(), type: z.number().default(1), name: z.string(),
  description: z.string().default(""), options: z.array(optionSchema).default([]),
  default_member_permissions: z.string().nullable().default(null), dm_permission: z.boolean().default(true) });
const commandList = z.array(commandSchema);
const loadedDefinition = z.object({ definition: z.instanceof(SlashCommandBuilder) });
const retiredCommands = new Set(["cooldown", "ignore", "initiative"]);

export function commandDefinitions(modules: Iterable<unknown>) {
  return Array.from(modules, (module) => loadedDefinition.parse(module).definition.toJSON());
}

function comparableCommands(value: unknown) {
  return commandList.parse(JSON.parse(JSON.stringify(value)))
    .map(({ id: _id, ...command }) => command).sort((a, b) => a.name.localeCompare(b.name));
}

export async function synchronizeCommands(rest: Pick<REST, "get" | "put" | "delete">, registration: {
  applicationId: string; guildIds: string[]; definitions: ReturnType<typeof commandDefinitions>;
}) {
  if (!registration.definitions.length) throw new Error("No commands loaded; refusing to replace Discord's registry.");
  const route = Routes.applicationCommands(registration.applicationId);
  const global = await rest.get(route);
  const changed = !isDeepStrictEqual(comparableCommands(global), comparableCommands(registration.definitions));
  if (changed) await rest.put(route, { body: registration.definitions });
  const names = new Set([...registration.definitions.map((command) => command.name), ...retiredCommands]);
  let duplicatesRemoved = 0;
  for (const guildId of registration.guildIds) {
    const commands = commandList.parse(await rest.get(Routes.applicationGuildCommands(registration.applicationId, guildId)));
    for (const command of commands) {
      if (command.type !== 1 || !names.has(command.name) || !command.id) continue;
      await rest.delete(Routes.applicationGuildCommand(registration.applicationId, guildId, command.id));
      duplicatesRemoved++;
    }
  }
  return { changed, duplicatesRemoved, globalCommands: registration.definitions.length };
}
