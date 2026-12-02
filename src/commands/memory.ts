import { ChatInputCommandInteraction, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { renderMemoryBrowser } from "@/memory/browser/panel";

export const name = "Memory";
export const definition = new SlashCommandBuilder().setName("memory").setDescription("Open Frank's private memory browser")
  .setDMPermission(false).setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addUserOption(option => option.setName("user").setDescription("Whose memories to inspect; defaults to you"));

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server to manage memory in a server.", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await interaction.editReply(await renderMemoryBrowser(interaction.guildId, {
    owner: interaction.user.id, target: interaction.options.getUser("user")?.id ?? interaction.user.id,
    expires: Math.floor(Date.now() / 1000) + 1200, page: 0, filter: "a", row: "", action: "profile",
  }, { profile: true }));
}
