import { ChatInputCommandInteraction, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { setChannelInitiative, setInitiativeNotifications } from "@/frank/initiativeStore";
import { executeDeferredCommand } from "@/runtime/deferredCommand";

export const name = "Initiative";
export const definition = new SlashCommandBuilder().setName("initiative")
  .setDescription("Control Frank's follow-ups and notifications")
  .addSubcommand((command) => command.setName("channel").setDescription("Enable or disable initiative in this channel")
    .addBooleanOption((option) => option.setName("enabled").setDescription("Allow Frank to initiate here").setRequired(true)))
  .addSubcommand((command) => command.setName("notifications").setDescription("Allow or block follow-up pings to you")
    .addBooleanOption((option) => option.setName("enabled").setDescription("Allow requested reminder pings").setRequired(true)));

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) {
    await interaction.reply({ content: "Use this command in a server.", flags: MessageFlags.Ephemeral });
    return;
  }
  const guildId = interaction.guildId;
  await executeDeferredCommand(interaction, async () => {
    const enabled = interaction.options.getBoolean("enabled", true);
    if (interaction.options.getSubcommand() === "channel") {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        return { content: "You need Manage Server to control initiative in this channel." };
      }
      await setChannelInitiative(guildId, interaction.channelId, enabled);
      return { content: enabled ? "Frank can initiate follow-ups here." : "Frank won't initiate follow-ups here." };
    }
    await setInitiativeNotifications(guildId, interaction.user.id, enabled);
    return { content: enabled ? "Frank can ping you for reminders you request." : "Frank's follow-ups won't ping you." };
  });
}
