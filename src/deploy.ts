import { REST, Routes } from "discord.js";
import path from "node:path";
import { z } from "zod";
import { client } from "@/client";
import { loadCommandsFromDirectory } from "@/runtime/modules";
import { commandDefinitions, synchronizeCommands } from "@/runtime/commandRegistration";
import { sequelize } from "@/database";

export async function deploy() {
  const token = process.env.DISCORD_TOKEN;
  if (!token) throw new Error("DISCORD_TOKEN is required to synchronize commands.");
  const rest = new REST({ version: "10" }).setToken(token);
  const app = z.object({ id: z.string() }).parse(await rest.get(Routes.currentApplication()));
  const guilds = z.array(z.object({ id: z.string() })).parse(await rest.get(Routes.userGuilds()));
  await loadCommandsFromDirectory(path.join(import.meta.dir, "commands"));
  const result = await synchronizeCommands(rest, { applicationId: app.id, guildIds: guilds.map((guild) => guild.id),
    definitions: commandDefinitions(client.commands.values()) });
  console.log(JSON.stringify(result));
}

if (import.meta.main) {
  try { await deploy(); }
  finally { await sequelize.close(); client.destroy(); }
}
