import { client } from "@/client";
import { logError, logWarn } from "@/log";
import { runDiscordHandler } from "@/runtime/discordHandlers";
import { Events, SlashCommandBuilder } from "discord.js";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";

export const loadedCommands: string[] = [];
export const loadedEvents: string[] = [];
const commandModule = z.object({ name: z.string(), definition: z.instanceof(SlashCommandBuilder),
  execute: z.function().args().returns(z.unknown()) });
const eventModule = z.object({ name: z.string(), type: z.enum([Events.ClientReady, Events.MessageCreate, Events.MessageDelete,
  Events.MessageUpdate, Events.MessageReactionAdd, Events.TypingStart]), once: z.boolean().optional(),
  execute: z.function().args().returns(z.unknown()) });

async function loadCommandFile(
  filePath: string,
  fileName: string,
): Promise<void> {
  try {
    const command = commandModule.parse(await import(filePath));
    client.commands.set(command.definition.name, command);
    loadedCommands.push(command.name);
  } catch (error) {
    logError("loader", `Failed to load command ${fileName}`, error, {
      filePath,
    });
  }
}

export async function loadCommandsFromDirectory(dirPath: string): Promise<void> {
  if (!fs.existsSync(dirPath)) {
    return;
  }

  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);

      if (entry.isDirectory()) {
        await loadCommandsFromDirectory(fullPath);
      } else if (
        entry.isFile() &&
        (entry.name.endsWith(".js") || entry.name.endsWith(".ts"))
      ) {
        await loadCommandFile(fullPath, entry.name);
      }
    }
  } catch (error) {
    logError("loader", "Failed to read commands directory", error, {
      dirPath,
    });
  }
}

async function loadEventFile(
  filePath: string,
  fileName: string,
): Promise<void> {
  try {
    const event = eventModule.parse(await import(filePath));
    loadedEvents.push(event.name);
    client.removeAllListeners(event.type);
    const handle = (...args: unknown[]) => {
      // EventEmitter does not await listeners; the boundary contains rejection.
      void runDiscordHandler(event.name, () => event.execute(...args));
    };
    if (!event.once) client.on(event.type, handle);
    else if (event.type === Events.ClientReady && client.isReady()) {
      await runDiscordHandler(event.name, () => event.execute(client));
    } else client.once(event.type, handle);
  } catch (error) {
    logError("loader", `Failed to load event ${fileName}`, error, {
      filePath,
    });
  }
}

export async function loadEventsFromDirectory(dirPath: string): Promise<void> {
  if (!fs.existsSync(dirPath)) {
    logWarn("loader", "No events directory found; skipping event loading", {
      dirPath,
    });
    return;
  }

  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);

      if (entry.isDirectory()) {
        await loadEventsFromDirectory(fullPath);
      } else if (
        entry.isFile() &&
        (entry.name.endsWith(".js") || entry.name.endsWith(".ts"))
      ) {
        await loadEventFile(fullPath, entry.name);
      }
    }
  } catch (error) {
    logError("loader", "Failed to read events directory", error, {
      dirPath,
    });
  }
}
