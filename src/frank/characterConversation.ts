import type { ModelMessage, UserContent } from "ai";
import { prepareConversationMedia } from "@/frank/characterMedia";
import { conversationMessages } from "@/frank/conversationContext";
import { humanizeDiscordContent, renderVisibleMessage } from "@/frank/messageContext";
import { buildCharacterUserPrompt } from "@/frank/prompt";
import type { ResponseSnapshot } from "@/frank/types";

export async function buildCharacterConversation(snapshot: ResponseSnapshot, signal: AbortSignal): Promise<ModelMessage[]> {
  const visible = conversationMessages(snapshot);
  const media = await prepareConversationMedia(snapshot, signal);
  const messages: ModelMessage[] = [{ role: "user", content: buildCharacterUserPrompt(snapshot) }];
  for (const message of visible) {
    if (message.fromBot) {
      messages.push({ role: "assistant", content: humanizeDiscordContent(message) });
      continue;
    }
    const text = `[message ${message.id}] ${renderVisibleMessage(message, visible)}`;
    const visuals = media.filter((attachment) => attachment.messageId === message.id);
    const content: UserContent = [{ type: "text", text }];
    for (const attachment of visuals) {
      content.push({ type: "text", text: attachment.image ? `Visual: ${attachment.name}` :
        `Visual ${attachment.name} is unavailable; its contents are unknown.` });
      if (attachment.image) content.push({ type: "image", image: attachment.image, mediaType: "image/jpeg" });
    }
    messages.push({ role: "user", content: visuals.length ? content : text });
  }
  return messages;
}
