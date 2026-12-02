import { ActionRowBuilder, ButtonBuilder, ButtonStyle, SectionBuilder, StringSelectMenuBuilder,
  TextDisplayBuilder } from "discord.js";
import { configId, type ConfigSession } from "@/configuration/session";

export function toggleControl(owner: string, options: {
  action: ConfigSession["action"]; title: string; description: string; enabled: boolean;
}) {
  return new SectionBuilder().addTextDisplayComponents(new TextDisplayBuilder()
    .setContent(`**${options.title}**\n${options.description}`)).setButtonAccessory(new ButtonBuilder()
    .setCustomId(configId(owner, options.action, String(!options.enabled)))
    .setLabel(options.enabled ? "On" : "Off").setStyle(options.enabled ? ButtonStyle.Success : ButtonStyle.Secondary));
}

export function selectControl(owner: string, options: {
  action: ConfigSession["action"]; placeholder: string;
  choices: Array<{ label: string; value: string; description?: string }>; selected: string;
}) {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
    .setCustomId(configId(owner, options.action)).setPlaceholder(options.placeholder)
    .addOptions(options.choices.map((choice) => ({ ...choice, default: choice.value === options.selected }))));
}

export function panelButton(owner: string, action: ConfigSession["action"], label: string, value = "") {
  return new ButtonBuilder().setCustomId(configId(owner, action, value)).setLabel(label).setStyle(ButtonStyle.Secondary);
}
