import { ActionRowBuilder, ButtonBuilder, ChannelSelectMenuBuilder, ChannelType, ContainerBuilder, TextDisplayBuilder } from "discord.js";
import { z } from "zod";
import { configId } from "@/configuration/session";
import { panelButton } from "@/configuration/controls";

const channelList = z.array(z.string().regex(/^\d+$/));
export function configuredChannels(value: string | null | undefined): string[] {
  if (!value) return [];
  try { return channelList.parse(JSON.parse(value)); }
  catch { throw new Error("Saved channel rules could not be read. They have not been changed."); }
}

export function channelControls(container: ContainerBuilder, owner: string, lists: { allow: string[]; deny: string[] }) {
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent("### Channels\nAn allowlist limits Frank to those channels. Without an allowlist, the blocklist applies. Selecting one list clears the other."));
  for (const action of ["allow", "deny"] as const) {
    const ids = lists[action];
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${action === "allow" ? "Allowlist" : "Blocklist"}**\n${
      ids.length ? ids.map((id) => `<#${id}>`).join(" ").slice(0, 2500) : "No channels selected"}`));
    const select = new ChannelSelectMenuBuilder().setCustomId(configId(owner, action)).setMinValues(0).setMaxValues(25)
      .setPlaceholder(action === "allow" ? "Only let Frank talk in these channels" : "Keep Frank out of these channels")
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);
    if (ids.length <= 25) select.setDefaultChannels(ids);
    else container.addTextDisplayComponents(new TextDisplayBuilder().setContent("This list has more than 25 channels. A new selection replaces the full list."));
    container.addActionRowComponents(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(select));
  }
  container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(panelButton(owner, "clear_channels", "Allow all channels")));
}
