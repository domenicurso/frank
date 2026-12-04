import { conversationTime } from "./time";
import { humanizeDiscordContent, renderVisibleMessage } from "./messageContext";
import type { VisibleMessage } from "./contextTypes";

export function renderTranscriptMessage(message: VisibleMessage, visible: VisibleMessage[]): string {
  const reply = message.replyToMessageId ? `; replying to ${message.replyToMessageId}` : "";
  if (message.fromBot) return `[Frank sent message ${message.id} at ${conversationTime(message.createdAt)}${reply}]\n${humanizeDiscordContent(message)}`;
  return `[message ${message.id} by ${message.authorId} at ${conversationTime(message.createdAt)}${reply}] ${renderVisibleMessage(message, visible)}`;
}
