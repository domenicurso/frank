import { ActionRowBuilder, ButtonBuilder, ContainerBuilder, TextDisplayBuilder } from "discord.js";
import type { FrankGuildSettings } from "@/configuration/types";
import { FRANK_MAX_BURST_MESSAGES } from "@/runtime/limits";
import { panelButton, selectControl, toggleControl } from "@/configuration/controls";

export function conversationControls(container: ContainerBuilder, owner: string, settings: FrankGuildSettings) {
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent("### Conversation\nChoose when Frank joins in and how he delivers replies."))
    .addActionRowComponents(selectControl(owner, { action: "attention", placeholder: "When Frank joins",
      selected: settings.attentionMode, choices: [
        { label: "Follow conversations", value: "conversation-aware", description: "Answer people addressing Frank and continue his conversations" },
        { label: "Join open questions too", value: "opportunistic", description: "Also join room questions and invitations, subject to cooldown" },
      ] }));
  const controls = [
    { action: "mentions" as const, title: "Answer mentions", description: "Reply when someone mentions Frank.", enabled: settings.allowedMentions },
    { action: "replies" as const, title: "Answer replies", description: "Reply when someone responds to Frank's message.", enabled: settings.allowedReplies },
    { action: "reactions" as const, title: "Emoji reactions", description: "Let Frank react to messages.", enabled: settings.reactionsEnabled },
  ];
  for (const control of controls) container.addSectionComponents(toggleControl(owner, control));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent("**Messages per response**\nA maximum, not a target. Frank can still send a single message."))
    .addActionRowComponents(selectControl(owner, { action: "cap", placeholder: "Maximum messages", selected: String(settings.maxBurstMessages),
      choices: Array.from({ length: FRANK_MAX_BURST_MESSAGES }, (_, index) => ({ label: String(index + 1), value: String(index + 1) })) }));
  const durations = [...new Set([0, 15, 30, 60, 120, 300, 600, settings.cooldownSeconds])].sort((a, b) => a - b);
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**Ambient cooldown: ${settings.cooldownSeconds}s**\nSpaces out unsolicited room replies. Direct mentions and replies still get answered.`))
    .addActionRowComponents(selectControl(owner, { action: "cooldown", placeholder: "Ambient cooldown", selected: String(settings.cooldownSeconds),
      choices: durations.map((seconds) => ({ label: `${seconds} seconds`, value: String(seconds) })) }))
    .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(panelButton(owner, "cooldown_form", "Custom cooldown")));
}
