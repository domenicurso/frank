import { ChatInputCommandInteraction, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { renderConfigPanel } from "@/frank/configuration/panel";

export const name = "Frank";
export const definition = new SlashCommandBuilder().setName("frank")
  .setDescription("Open Frank's private settings panel").setDMPermission(false);

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) {
    await interaction.reply({ content: "Open /frank in a server.", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const context = { owner: interaction.user.id, guildId: interaction.guildId, channelId: interaction.channelId,
    admin: interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false };
  await interaction.editReply(await renderConfigPanel(context, context.admin ? "conversation" : "followups"));
}
