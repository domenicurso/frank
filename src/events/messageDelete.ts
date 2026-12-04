import { recordConversationDeletion } from "@/conversation/history/discord";
import { isUserIgnored } from "@/configuration/ignores";
import { ingestMessageDelete } from "@/conversation/ingress";
import { Events, Message } from "discord.js";
import type { PartialMessage } from "discord.js";

export const name = "MessageDelete";
export const type = Events.MessageDelete;

export async function execute(message: Message | PartialMessage) {
  if (await isUserIgnored(message.guildId, message.author?.id)) return;
  if (message.guild && message.channel?.isTextBased()) {
    await recordConversationDeletion(message);
    await ingestMessageDelete(message);
  }
}
