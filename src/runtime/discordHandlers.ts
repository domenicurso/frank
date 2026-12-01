import { client } from "@/client";
import { logError, logInfo } from "@/log";
import { MessageFlags, type ChatInputCommandInteraction } from "discord.js";

export async function runDiscordHandler(name: string, task: () => unknown): Promise<void> {
  try {
    await task();
  } catch (error) {
    logError("discord", `Handler ${name} failed`, error);
  }
}

export async function dispatchCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  const command = client.commands.get(interaction.commandName);
  if (!command) {
    logError("discord", "Slash command was invoked but not found", undefined, {
      commandName: interaction.commandName, userId: interaction.user.id,
    });
    return;
  }
  try {
    logInfo("discord", "Slash command executed", {
      command: command.name, user: interaction.user.username,
      userId: interaction.user.id, guildId: interaction.guildId,
    });
    await command.execute(interaction);
  } catch (error) {
    logError("discord", `Command ${command.name} failed`, error, {
      userId: interaction.user.id, guildId: interaction.guildId,
    });
    await runDiscordHandler(`${command.name} error reply`, async () => {
      const content = "There was an error while executing this command!";
      if (interaction.deferred && !interaction.replied) await interaction.editReply({ content, embeds: [] });
      else if (interaction.replied) await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    });
  }
}
