import { recordConversationMessage } from "@/conversation/history/discord";
import { isUserIgnored } from "@/configuration/ignores";
import { ingestMessageUpdate } from "@/conversation/ingress";
import { Events, Message } from "discord.js";
import type { PartialMessage } from "discord.js";

export const name = "MessageUpdate";
export const type = Events.MessageUpdate;

export async function execute(
  oldMessage: Message | PartialMessage,
  newMessage: Message | PartialMessage,
) {
  if (await isUserIgnored(newMessage.guildId, newMessage.author?.id ?? oldMessage.author?.id)) return;
  await recordConversationMessage(newMessage);
  await ingestMessageUpdate(oldMessage, newMessage);
}
