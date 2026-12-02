import { renderVisibleMessage } from "@/conversation/messageContext";
import type { ResponseSnapshot } from "@/character/types";
import type { VisibleMessage } from "@/conversation/contextTypes";

export function conversationMessages(snapshot: Pick<ResponseSnapshot, "visibleMessages" | "focusMessages">): VisibleMessage[] {
  const byId = new Map(snapshot.visibleMessages.map((message) => [message.id, message]));
  for (const message of snapshot.focusMessages ?? []) byId.set(message.id, message);
  return [...byId.values()].sort((left, right) =>
    Date.parse(left.createdAt) - Date.parse(right.createdAt));
}

export function renderConversation(snapshot: Pick<ResponseSnapshot, "visibleMessages" | "focusMessages">): string {
  const messages = conversationMessages(snapshot);
  const focus = new Set(snapshot.focusMessages?.map((message) => message.id));
  return messages.map((message) => {
    const flags = [message.fromBot ? "Frank" : "human", focus.has(message.id) ? "trigger" : "context"];
    return `[${message.createdAt}] [${flags.join(", ")}] [id:${message.id}]\n` +
      renderVisibleMessage(message, messages);
  }).join("\n\n");
}
