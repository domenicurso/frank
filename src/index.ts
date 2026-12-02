import { handleMemoryInteraction } from "@/memory/browser/interactions";
import { handleConfigInteraction } from "@/configuration/interactions";
import { client } from "@/client";
import {
  initializeDatabase,
  setDiscordClient,
} from "@/database";
import { startRuntimeDiagnostics } from "@/diagnostics";
import { logError } from "@/log";
import { dispatchCommand, runDiscordHandler } from "@/runtime/discordHandlers";
import { loadedCommands, loadedEvents, loadCommandsFromDirectory, loadEventsFromDirectory } from "@/runtime/modules";
import { installProcessHandlers } from "@/runtime/shutdown";

import chalk from "chalk";
import { Events } from "discord.js";
import path from "node:path";

const startTime = Date.now();

const now = new Date()
  .toLocaleString("en-US", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
  .replace(",", "");

console.log(chalk.cyan(`\n[${now}]`));
console.log(chalk.cyan.bold(`Initializing...\n`));
client.commands.clear();

// Database initialization happens in initializeDatabase()

// create & load commands
const commandsPath = path.join(__dirname, "commands");

await loadCommandsFromDirectory(commandsPath);
await loadEventsFromDirectory(path.join(__dirname, "events"));

console.log(
  chalk.green(`Commands loaded`),
  ["", ...loadedCommands]
    .map((cmd) => chalk.white(cmd))
    .join(chalk.gray("\n  - ")),
);

console.log(
  chalk.green(`\nEvents loaded`),
  ["", ...loadedEvents]
    .map((event) => chalk.white(event))
    .join(chalk.gray("\n  - ")),
);

client.removeAllListeners(Events.InteractionCreate);
client.on(Events.InteractionCreate, (interaction) => {
  // The boundary consumes failures because EventEmitter cannot await this task.
  void runDiscordHandler("interactionCreate", async () => {
    if (interaction.isChatInputCommand()) await dispatchCommand(interaction);
    else {
      await handleConfigInteraction(interaction);
      await handleMemoryInteraction(interaction);
    }
  });
});
client.on(Events.Error, (error) => logError("discord", "Client error", error));
client.on(Events.ShardError, (error, shardId) => logError("discord", "Shard connection error", error, { shardId }));

console.log();

// Initialize database before logging in
try {
  const isDevelopment =
    process.env.NODE_ENV === "development" || !process.env.DATABASE_URL;
  console.log(
    chalk.blue(
      `[DB] Using ${isDevelopment ? "SQLite (development)" : "PostgreSQL (production)"} database`,
    ),
  );
  await initializeDatabase();
  console.log(chalk.green("\nDatabase initialized successfully!"));
} catch (error) {
  logError("boot", "Failed to initialize database", error);
  process.exit(1);
}

// Set Discord client for database operations (auto-unlock, etc.)
setDiscordClient(client);
console.log(chalk.green("Discord client configured for database operations!"));
startRuntimeDiagnostics();

console.log(chalk.cyan.bold(`\nInitialized in ${Date.now() - startTime}ms!\n`));

installProcessHandlers();

await client.login(process.env.DISCORD_TOKEN);
