import { conversationTime } from "@/conversation/time";
import type { ModelMessage, UserContent } from "ai";
import { prepareConversationMedia } from "@/character/media";
import { conversationMessages } from "@/conversation/conversationContext";
import { humanizeDiscordContent, renderVisibleMessage } from "@/conversation/messageContext";
import { buildCharacterUserPrompt } from "@/character/prompt";
import type { ResponseSnapshot } from "@/character/types";

export async function buildCharacterConversation(snapshot: ResponseSnapshot, signal: AbortSignal): Promise<ModelMessage[]> {
  const visible = conversationMessages(snapshot);
  const media = await prepareConversationMedia(snapshot, signal);
  const messages: ModelMessage[] = [];
  for (const message of visible) {
    if (message.fromBot) {
      messages.push({ role: "assistant", content: `[Frank sent message ${message.id} at ${conversationTime(message.createdAt)}${message.replyToMessageId ? `; replying to ${message.replyToMessageId}` : ""}]\n${humanizeDiscordContent(message)}` });
      continue;
    }
    const text = `[message ${message.id} at ${conversationTime(message.createdAt)}] ${renderVisibleMessage(message, visible)}`;
    const visuals = media.filter((attachment) => attachment.messageId === message.id);
    const content: UserContent = [{ type: "text", text }];
    for (const attachment of visuals) {
      content.push({ type: "text", text: attachment.image ? `Visual: ${attachment.name}` :
        `Visual ${attachment.name} is unavailable; its contents are unknown.` });
      if (attachment.image) content.push({ type: "image", image: attachment.image, mediaType: "image/jpeg" });
    }
    messages.push({ role: "user", content: visuals.length ? content : text });
  }
  const context: ModelMessage = { role: "user", content: buildCharacterUserPrompt(snapshot) };
  if (messages[0]?.role === "assistant") messages.unshift({ role: "user", content: "Earlier channel messages:" });
  messages.push(context);
  return messages;
}
