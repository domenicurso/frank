import type { Message, PartialMessage } from "discord.js";
import { client } from "@/client";
import { isFrankChannelAllowed, getFrankGuildSettings } from "@/configuration/settings";
import { isDebugMessage } from "@/diagnostics/traceFormat";
import { visibleDiscordMessage } from "@/conversation/discordContext";
import { archiveMessages, deleteArchivedMessage } from "./archive";
import { enqueueLearningMessages } from "@/memory/scheduling";
import { deleteLearningMessage } from "@/memory/inbox";
import { logError } from "@/log";

export async function recordConversationMessage(input: Message | PartialMessage) {
  try {
    const message = input.partial ? await input.fetch() : input;
    if (!message.guildId || (message.author.bot && message.author.id !== client.user?.id) || isDebugMessage(message)) return;
    if (!(await getFrankGuildSettings(message.guildId)).enabled || !await isFrankChannelAllowed(message.guildId, message.channelId)) return;
    const scope = { guildId: message.guildId, channelId: message.channelId };
    const visible = visibleDiscordMessage(message);
    await archiveMessages(scope, [visible]);
    await enqueueLearningMessages(scope, [visible]);
  } catch (error) {
    // A transcript write must not prevent the existing ingestion boundary from scheduling a reply.
    logError("context", "Could not archive Discord message", error);
  }
}

export async function recordConversationDeletion(message: Message | PartialMessage) {
  try {
    if (!message.guildId || isDebugMessage(message)) return;
    const scope = { guildId: message.guildId, channelId: message.channelId };
    await deleteArchivedMessage(scope, message.id);
    await deleteLearningMessage(scope, message.id);
  } catch (error) { logError("context", "Could not remove deleted message from transcript", error); }
}
