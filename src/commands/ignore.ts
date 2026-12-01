import { GREEN, RED } from "@/constants";
import { ignoreExpiry, listUserIgnores, removeUserIgnore, setUserIgnore } from "@/frank/userIgnores";
import { executeDeferredCommand } from "@/runtime/deferredCommand";
import { createEmbed } from "@/utils/embeds";

import { ChatInputCommandInteraction, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";

export const name = "Ignore";
export const definition = new SlashCommandBuilder()
  .setName("ignore").setDescription("Control who Frank ignores in this server")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((command) => command.setName("add").setDescription("Make Frank ignore a user")
    .addUserOption((option) => option.setName("user").setDescription("User to ignore").setRequired(true))
    .addStringOption((option) => option.setName("duration")
      .setDescription("For example 30m, 2h, or 7d; omit to ignore indefinitely").setMaxLength(32)))
  .addSubcommand((command) => command.setName("remove").setDescription("Let Frank respond to a user again")
    .addUserOption((option) => option.setName("user").setDescription("User to stop ignoring").setRequired(true)))
  .addSubcommand((command) => command.setName("list").setDescription("Show users Frank currently ignores"));


export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId;
  if (!guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server to control ignores in this server.",
      flags: MessageFlags.Ephemeral });
    return;
  }
  await executeDeferredCommand(interaction, async () => {
    const action = interaction.options.getSubcommand();
    if (action === "list") {
      const ignores = await listUserIgnores(guildId);
      const lines = ignores.map((ignore) => `<@${ignore.userId}> — ${formatExpiry(ignore.expiresAt)}`);
      return { embeds: [createEmbed(GREEN, "Ignored Users", (lines.join("\n") || "Frank is not ignoring anyone.").slice(0, 4000))] };
    }
    const user = interaction.options.getUser("user", true);
    if (action === "remove") {
      await removeUserIgnore(guildId, user.id);
      return { embeds: [createEmbed(GREEN, "Ignore Removed", `Frank can respond to ${user.username} again.`)] };
    }
    if (action !== "add") throw new Error("Unknown ignore subcommand");
    let expiresAt: Date | null;
    try { expiresAt = ignoreExpiry(interaction.options.getString("duration")); }
    catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return { embeds: [createEmbed(RED, "Invalid Duration", error.message)] };
    }
    await setUserIgnore(guildId, user.id, expiresAt);
    return { embeds: [createEmbed(GREEN, "User Ignored", `Frank will ignore ${user.username} ${formatExpiry(expiresAt)}.`)] };
  });
}

function formatExpiry(expiresAt: Date | null): string {
  return expiresAt ? `until <t:${Math.floor(expiresAt.getTime() / 1000)}:F>` : "indefinitely";
}
