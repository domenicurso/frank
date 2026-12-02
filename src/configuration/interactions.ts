import { ActionRowBuilder, MessageFlags, ModalBuilder, PermissionFlagsBits, TextInputBuilder, TextInputStyle,
  type Interaction, type ButtonInteraction } from "discord.js";
import { z } from "zod";
import { logError } from "@/log";
import { applyConfigAction } from "@/configuration/updates";
import { configAccess, configId, pageSchema, parseConfigSession, type ConfigSession } from "@/configuration/session";
import { renderConfigPanel } from "@/configuration/panel";

export async function handleConfigInteraction(interaction: Interaction): Promise<void> {
  if (!(interaction.isButton() || interaction.isStringSelectMenu() || interaction.isChannelSelectMenu() ||
    interaction.isUserSelectMenu() || interaction.isModalSubmit()) || !interaction.customId.startsWith("frankcfg:")) return;
  try {
    const session = parseConfigSession(interaction.customId);
    if (session.action === "page" && interaction.isStringSelectMenu()) session.value = pageSchema.parse(interaction.values[0]);
    const denied = configAccess(session, { id: interaction.user.id, guildId: interaction.guildId,
      permissions: interaction.memberPermissions });
    if (denied || !interaction.guildId) {
      await interaction.reply({ content: denied ?? "Use /frank in a server.", flags: MessageFlags.Ephemeral });
      return;
    }
    if (interaction.isButton() && (session.action === "cooldown_form" || session.action === "ignore_form")) {
      await showConfigForm(interaction, session);
      return;
    }
    const values = interaction.isModalSubmit() ? [interaction.fields.getTextInputValue("value")] :
      interaction.isButton() ? [] : interaction.values;
    if (interaction.isModalSubmit() && !interaction.isFromMessage()) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    else await interaction.deferUpdate();
    const context = { owner: session.owner, guildId: interaction.guildId, channelId: interaction.channelId ?? "",
      admin: interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false };
    const update = await applyConfigAction(context, session, values);
    await interaction.editReply(await renderConfigPanel(context, update.page, update));
  } catch (error) {
    logError("config", "Settings interaction failed", error);
    const content = error instanceof RangeError ? error.message : error instanceof z.ZodError
      ? "That value is invalid. Reopen /frank and choose a valid setting." : "Could not save settings. Try again.";
    if (interaction.deferred || interaction.replied) await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
  }
}

async function showConfigForm(interaction: ButtonInteraction, session: ConfigSession) {
  const cooldown = session.action === "cooldown_form";
  const input = new TextInputBuilder().setCustomId("value").setStyle(TextInputStyle.Short)
    .setLabel(cooldown ? "Seconds (0–600)" : "Duration (blank = indefinitely)")
    .setPlaceholder(cooldown ? "30" : "30m, 2h, 7d").setRequired(cooldown).setMaxLength(32);
  const modal = new ModalBuilder().setCustomId(configId(session.owner, cooldown ? "cooldown_save" : "ignore_save", session.value))
    .setTitle(cooldown ? "Ambient cooldown" : "Ignore duration")
    .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
  await interaction.showModal(modal);
}
