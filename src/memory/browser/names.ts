import { ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, type ButtonInteraction, escapeMarkdown } from "discord.js";
import { editPersonNames, getPerson, observePerson } from "@/memory/identity/store";
import { client } from "@/client";
import { memoryId, type BrowserSession } from "./session";

export async function namesSection(guildId: string, userId: string) {
  const person = await getPerson(guildId, userId);
  return `### Names\n**Preferred name:** ${escapeMarkdown(person?.preferredName || "Not set")}\n` +
    `**Also known as:** ${person?.aliases.length ? person.aliases.map(name => escapeMarkdown(name)).join(", ") : "None saved"}\n` +
    `**Discord:** ${escapeMarkdown(person?.displayName || "Unknown")} · ${escapeMarkdown(person?.username || userId)}\n` +
    "Names are saved separately from opinions and events; aliases identify this account even when it is not in recent chat.";
}

export async function showNamesForm(interaction: ButtonInteraction, session: BrowserSession, guildId: string) {
  const user = await client.users.fetch(session.target);
  const member = await interaction.guild?.members.fetch(session.target).catch(() => null);
  await observePerson(guildId, { id: user.id, username: user.username, displayName: member?.displayName ?? user.displayName });
  const person = await getPerson(guildId, session.target);
  const name = new TextInputBuilder().setCustomId("preferred").setLabel("Preferred name").setStyle(TextInputStyle.Short)
    .setMaxLength(60).setRequired(false).setValue(person?.preferredName ?? "");
  const aliases = new TextInputBuilder().setCustomId("aliases").setLabel("Other names — one per line").setStyle(TextInputStyle.Paragraph)
    .setMaxLength(1200).setRequired(false).setValue(person?.aliases.join("\n") ?? "");
  await interaction.showModal(new ModalBuilder().setCustomId(memoryId(session, { action: "savenames" })).setTitle("Edit names")
    .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(name), new ActionRowBuilder<TextInputBuilder>().addComponents(aliases)));
}

export async function saveNames(guildId: string, session: BrowserSession, values: string[]) {
  await editPersonNames(guildId, session.target, { preferredName: values[0] ?? "",
    aliases: (values[1] ?? "").split("\n").map(name => name.trim()).filter(Boolean) });
}
