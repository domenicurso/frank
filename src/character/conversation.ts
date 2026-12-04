import { renderTranscriptMessage } from "@/conversation/transcript";
import type { ModelMessage, UserContent } from "ai";
import { prepareConversationMedia } from "@/character/media";
import { conversationMessages } from "@/conversation/conversationContext";
import { buildCharacterUserPrompt } from "@/character/prompt";
import type { ResponseSnapshot } from "@/character/types";

export async function buildCharacterConversation(snapshot: ResponseSnapshot, signal: AbortSignal): Promise<ModelMessage[]> {
  const visible = snapshot.conversationHistory ?? conversationMessages(snapshot);
  const media = await prepareConversationMedia(snapshot, signal);
  const messages: ModelMessage[] = [];
  for (const message of visible) messages.push({ role: message.fromBot ? "assistant" : "user", content: renderTranscriptMessage(message, visible) });
  for (const attachment of media) {
    const content: UserContent = [{ type: "text", text:
      `Current visual for message ${attachment.messageId} from ${attachment.authorToken}: ${attachment.name}. ${attachment.content}` }];
    if (attachment.image) content.push({ type: "image", image: attachment.image, mediaType: "image/jpeg" });
    else content.push({ type: "text", text: "This visual is unavailable; its contents are unknown." });
    messages.push({ role: "user", content });
  }
  const context: ModelMessage = { role: "user", content: buildCharacterUserPrompt(snapshot) };
  if (messages[0]?.role === "assistant") messages.unshift({ role: "user", content: "Earlier channel messages:" });
  messages.push(context);
  return messages;
}
