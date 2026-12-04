import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, UserSelectMenuBuilder } from "discord.js";
import { memoryId, type BrowserSession } from "./session";

export function memoryButton(session: BrowserSession, action: BrowserSession["action"], label: string, disabled = false) {
  return new ButtonBuilder().setCustomId(memoryId(session, { action })).setLabel(label).setDisabled(disabled)
    .setStyle(action === "hide" ? ButtonStyle.Danger : ButtonStyle.Secondary);
}

export function browserNavigation(session: BrowserSession) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    memoryButton(session, "profile", "Profile"), memoryButton(session, "list", "Memories"),
    memoryButton(session, "add", "Add memory"), memoryButton(session, "names", "Names"), memoryButton(session, "frank", "Frank"));
}

export function personPicker(session: BrowserSession) {
  return new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(new UserSelectMenuBuilder()
    .setCustomId(memoryId(session, { action: "person" })).setPlaceholder("Choose whose memory to inspect")
    .setMinValues(1).setMaxValues(1).setDefaultUsers(session.target));
}

export function filterPicker(session: BrowserSession) {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
    .setCustomId(memoryId(session, { action: "filter" })).setPlaceholder("Memory visibility").addOptions([
      { label: "Active memories", value: "a", default: session.filter === "a" },
      { label: "Forgotten memories", value: "h", default: session.filter === "h" },
      { label: "All memories", value: "x", default: session.filter === "x" },
    ]));
}
