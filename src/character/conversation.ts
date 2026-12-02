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
  const context: ModelMessage = { role: "user", content: buildCharacterUserPrompt(snapshot) };
  // Event-triggered turns can follow Frank's own message; Gemini treats an
  // assistant ending as unsupported prefill, so put the actual activity last.
  if (messages.at(-1)?.role === "assistant") {
    if (messages[0]?.role === "assistant") messages.unshift({ role: "user", content: "Earlier channel messages:" });
    messages.push(context);
  }
  else messages.unshift(context);
  return messages;
}
