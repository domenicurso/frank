import { ActionRowBuilder, ButtonBuilder, ContainerBuilder, TextDisplayBuilder, UserSelectMenuBuilder } from "discord.js";
import { listUserIgnores, isUserIgnored } from "@/configuration/ignores";
import { configId, type PanelContext } from "@/configuration/session";
import { panelButton } from "@/configuration/controls";

export async function peopleControls(container: ContainerBuilder, context: PanelContext, selectedUser?: string) {
  const ignores = await listUserIgnores(context.guildId);
  const lines = ignores.slice(0, 15).map((ignore) => `<@${ignore.userId}> — ${ignore.expiresAt
    ? `until <t:${Math.floor(ignore.expiresAt.getTime() / 1000)}:f>` : "indefinitely"}`);
  if (ignores.length > 15) lines.push(`…and ${ignores.length - 15} more. Select a person to manage their ignore.`);
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`### People\nIgnored people cannot trigger replies or follow-ups.\n\n${lines.join("\n") || "Nobody is currently ignored."}`))
    .addActionRowComponents(new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(new UserSelectMenuBuilder()
      .setCustomId(configId(context.owner, "person")).setPlaceholder("Choose someone to manage").setMinValues(1).setMaxValues(1)));
  if (!selectedUser) return;
  const ignored = await isUserIgnored(context.guildId, selectedUser);
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**<@${selectedUser}>**\n${ignored ? "Currently ignored" : "Not ignored"}`));
  const row = new ActionRowBuilder<ButtonBuilder>();
  for (const duration of ["30m", "2h", "1d", "forever"]) row.addComponents(panelButton(context.owner, "ignore", duration, `${selectedUser},${duration}`));
  container.addActionRowComponents(row).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
    panelButton(context.owner, "ignore_form", "Custom duration", selectedUser),
    panelButton(context.owner, "unignore", "Stop ignoring", selectedUser)));
}
