import { ActionRowBuilder, ChannelSelectMenuBuilder, ChannelType, ContainerBuilder, TextDisplayBuilder } from "discord.js";
import { getTraceSettings, updateTraceSettings } from "@/diagnostics/traceSettings";
import { configId, type ConfigSession, type PanelContext } from "./session";
import { panelButton, toggleControl } from "./controls";
import { z } from "zod";

export async function debugControls(container: ContainerBuilder, context: PanelContext) {
  const settings = await getTraceSettings(context.guildId);
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent("### Live debug traces\nTool calls, returned evidence, model output, and turn decisions appear as separate diagnostic embeds. Anyone in the destination channel can read them; model inputs include recalled memories. Debug messages are excluded from Frank’s context."));
  const toggles = [
    ["debug_enabled", "Live traces", "Enable diagnostics without restarting Frank.", settings.enabled],
    ["debug_tools", "Tool calls and results", "Show which tools were called and what they returned.", settings.tools],
    ["debug_output", "Raw model output", "Show the model's returned text before delivery formatting.", settings.output],
    ["debug_inputs", "Model inputs", "Show the actual model context, including memory; image bytes are omitted.", settings.inputs],
    ["debug_decisions", "Turn decisions", "Show why Frank answered, waited, or stayed quiet.", settings.decisions],
  ] as const;
  for (const [action, title, description, enabled] of toggles) container.addSectionComponents(toggleControl(context.owner, { action, title, description, enabled }));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**Destination:** ${settings.destination ? `<#${settings.destination}>` : "Same channel as the conversation"}`))
    .addActionRowComponents(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(new ChannelSelectMenuBuilder()
      .setCustomId(configId(context.owner, "debug_destination")).setPlaceholder("Choose a separate debug channel")
      .setChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1)))
    .addActionRowComponents(new ActionRowBuilder<import("discord.js").ButtonBuilder>().addComponents(
      panelButton(context.owner, "debug_same", "Use conversation channel")));
}

export async function applyDebugAction(guildId: string, session: ConfigSession, value: string) {
  if (session.action === "debug_same") await updateTraceSettings(guildId, { destination: null });
  else if (session.action === "debug_destination") await updateTraceSettings(guildId, { destination: z.string().regex(/^\d{17,20}$/).parse(value) });
  else {
    const key = z.enum(["enabled", "tools", "output", "inputs", "decisions"]).parse(session.action.replace("debug_", ""));
    await updateTraceSettings(guildId, { [key]: z.enum(["true", "false"]).parse(value) === "true" });
  }
  return { page: "debug" as const, notice: "Debug settings saved." };
}
