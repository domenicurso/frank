import { conversationTime } from "./time";
import { humanizeDiscordContent, renderVisibleMessage } from "./messageContext";
import type { VisibleMessage } from "./contextTypes";

export function renderTranscriptMessage(message: VisibleMessage, visible: VisibleMessage[]): string {
  const time = conversationTime(message.createdAt);
  if (message.fromBot) return `[${time}] [Frank] ${humanizeDiscordContent(message)}`;
  return `[${time}] ${renderVisibleMessage(message, visible)}`;
}
