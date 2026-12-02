import { ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, type ButtonInteraction } from "discord.js";
import { listMemoryEvidence } from "@/database/stateStore";
import { memoryId, type BrowserSession } from "./session";

export async function showMemoryForm(interaction: ButtonInteraction, session: BrowserSession, guildId: string) {
  const editing = session.action === "edit";
  const record = editing ? (await listMemoryEvidence(guildId, "user", session.target)).find(item => String(item.id) === session.row) : null;
  if (editing && !record) throw new RangeError("That memory no longer exists for the selected person.");
  const input = new TextInputBuilder().setCustomId("content").setLabel("What Frank should remember")
    .setStyle(TextInputStyle.Paragraph).setMinLength(1).setMaxLength(1000).setRequired(true);
  if (record) input.setValue(record.content.slice(0, 1000));
  await interaction.showModal(new ModalBuilder().setCustomId(memoryId(session, { action: editing ? "saveedit" : "saveadd" }))
    .setTitle(editing ? "Correct memory" : "Add pinned memory")
    .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input)));
}
