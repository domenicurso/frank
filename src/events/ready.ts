import { startInitiativeWorker } from "@/initiative/worker";
import { commandDefinitions, synchronizeCommands } from "@/runtime/commandRegistration";
import chalk from "chalk";
import { Client, Events } from "discord.js";
import { startActivityUpdates, stopActivityUpdates } from "@/activity";
import { startFrankWorker } from "@/scheduling/worker";
import { startAIControllerWatchdog } from "@/events/ai";

export const name = "Ready";
export const type = Events.ClientReady;
export const once = true;

export async function execute(client: Client) {
  // if you have shutdown hooks elsewhere, keep stopActivityUpdates available
  startActivityUpdates(client);
  startFrankWorker();
  startInitiativeWorker();
  startAIControllerWatchdog(client);

  console.log(
    chalk.yellow("Ready!"),
    `Logged in as ${chalk.white.bold(client.user?.tag)}`,
  );

  console.log(
    `Serving ${chalk.yellow.bold(client.guilds.cache.size)} guild${
      client.guilds.cache.size === 1 ? "" : "s"
    }`,
    "\n",
  );

  console.log(chalk.green("Frank worker started!"));
  if (client.application) console.log("Discord commands synchronized", await synchronizeCommands(client.rest, {
    applicationId: client.application.id, guildIds: [...client.guilds.cache.keys()],
    definitions: commandDefinitions(client.commands.values()),
  }));
}

export { stopActivityUpdates };
