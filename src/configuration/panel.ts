import { debugControls } from "./debug";
import { ContainerBuilder, MessageFlags, TextDisplayBuilder, type InteractionEditReplyOptions } from "discord.js";
import { getGuildConfig } from "@/database";
import { getFrankGuildSettings } from "@/configuration/settings";
import { channelInitiativeEnabled, isNotificationOptedOut } from "@/initiative/store";
import { conversationControls } from "@/configuration/conversation";
import { channelControls, configuredChannels } from "@/configuration/channels";
import { peopleControls } from "@/configuration/people";
import { selectControl, toggleControl } from "@/configuration/controls";
import { configPages, type ConfigPage, type PanelContext } from "@/configuration/session";

export async function renderConfigPanel(context: PanelContext, page: ConfigPage, options: { person?: string; notice?: string } = {}) {
  const container = new ContainerBuilder().setAccentColor(0x527e70)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("## Frank settings\nOnly you can see this panel. Changes save immediately."));
  const selected = context.admin ? page : "followups";
  const pages = context.admin ? configPages : ["followups"] as const;
  const labels = { conversation: "Conversation & cooldown", channels: "Channels", people: "People & ignores", followups: "Follow-ups & notifications", debug: "Debug" };
  container.addActionRowComponents(selectControl(context.owner, { action: "page", placeholder: "Settings section", selected,
    choices: pages.map((value) => ({ value, label: labels[value] })) }));
  if (options.notice) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(options.notice));
  if (selected === "conversation") conversationControls(container, context.owner, await getFrankGuildSettings(context.guildId));
  if (selected === "channels") {
    const config = await getGuildConfig(context.guildId);
    if (!config) throw new Error("Could not load channel rules.");
    channelControls(container, context.owner, { allow: configuredChannels(config.whitelistedChannels), deny: configuredChannels(config.blacklistedChannels) });
  }
  if (selected === "people") await peopleControls(container, context, options.person);
  if (selected === "debug") await debugControls(container, context);
  if (selected === "followups") await followupControls(container, context);
  return { flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: { parse: [] } } satisfies InteractionEditReplyOptions;
}

async function followupControls(container: ContainerBuilder, context: PanelContext) {
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent("### Follow-ups\nFrank can revisit specific plans and ongoing bits. At most two initiations per server per 24 hours, four hours apart, between 10am and 10pm Eastern."));
  if (context.admin) container.addSectionComponents(toggleControl(context.owner, { action: "initiative", title: "Initiate in this channel",
    description: `Allow grounded follow-ups in <#${context.channelId}>. Channel rules and ignores still apply.`,
    enabled: await channelInitiativeEnabled(context.guildId, context.channelId) }));
  container.addSectionComponents(toggleControl(context.owner, { action: "notifications", title: "Ping me for reminders I request",
    description: "Personal setting. Other follow-ups do not ping; requested pings are limited to one per person per 24 hours.",
    enabled: !await isNotificationOptedOut(context.guildId, context.owner) }));
}
