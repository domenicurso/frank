import { showNamesForm } from "./names";
import { MessageFlags, type Interaction } from "discord.js";
import { z } from "zod";
import { logError } from "@/log";
import { applyMemoryAction } from "./actions";
import { showMemoryForm } from "./forms";
import { renderMemoryBrowser } from "./panel";
import { memoryAccess, parseMemorySession } from "./session";

export async function handleMemoryInteraction(interaction: Interaction) {
  if (!(interaction.isButton() || interaction.isStringSelectMenu() || interaction.isUserSelectMenu() || interaction.isModalSubmit()) ||
    !interaction.customId.startsWith("mem:")) return;
  try {
    const session = parseMemorySession(interaction.customId);
    const denied = memoryAccess(session, { id: interaction.user.id, guildId: interaction.guildId, permissions: interaction.memberPermissions });
    if (denied || !interaction.guildId) {
      await interaction.reply({ content: denied ?? "Use /memory in a server.", flags: MessageFlags.Ephemeral });
      return;
    }
    if (interaction.isButton() && session.action === "names") {
      await showNamesForm(interaction, session, interaction.guildId); return;
    }
    if (interaction.isButton() && (session.action === "add" || session.action === "edit")) {
      await showMemoryForm(interaction, session, interaction.guildId);
      return;
    }
    const values = interaction.isModalSubmit() ? session.action === "savenames" ?
      [interaction.fields.getTextInputValue("preferred"), interaction.fields.getTextInputValue("aliases")] : [interaction.fields.getTextInputValue("content")] :
      interaction.isButton() ? [] : interaction.values;
    if (interaction.isModalSubmit() && !interaction.isFromMessage()) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    else await interaction.deferUpdate();
    const result = await applyMemoryAction(interaction.guildId, session, values);
    await interaction.editReply(await renderMemoryBrowser(interaction.guildId, result.state, result));
  } catch (error) {
    logError("memory", "Memory browser interaction failed", error);
    const content = error instanceof RangeError ? error.message : error instanceof z.ZodError ?
      "Use a valid selection. Names need at most 60 characters each and 20 aliases; memory content needs 1–1000 characters." : "Memory could not be updated. Try again.";
    if (interaction.deferred || interaction.replied) await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
  }
}
