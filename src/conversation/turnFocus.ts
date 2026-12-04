import { conversationTime } from "./time";
import type { ResponseSnapshot } from "@/character/types";

export function turnFocus(snapshot: ResponseSnapshot): string | null {
  const focus = (snapshot.focusMessages ?? []).filter(message => !snapshot.focusAuthorId || message.authorId === snapshot.focusAuthorId);
  if (!focus.length) return null;
  const lastArrival = Math.max(...focus.map(message => Date.parse(message.createdAt)));
  const laterSends = snapshot.visibleMessages.filter(message => message.fromBot && Date.parse(message.createdAt) > lastArrival);
  const chronology = laterSends.length ? `\nFrank sent these messages AFTER the current sender spoke: ${laterSends.slice(-4).map(message => message.id).join(", ")}. The sender could not have been replying to those later statements. Do not scold them for missing something you only said afterward.` : "";
  return `Current turn: respond ONLY to ${focus.map(message => `${message.authorName} [message ${message.id}] (arrived ${conversationTime(message.createdAt)})`).join(", ")}.
Other people's messages are background for this turn, even if newer. Do not answer their separate questions or images in this response.
The Discord reply will attach to message ${snapshot.anchorMessageId ?? focus[0]?.id}. Keep your answer about this turn's sender and topic.${chronology}`;
}
