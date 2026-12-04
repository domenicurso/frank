import type { ResponseSnapshot } from "@/character/types";

export function turnFocus(snapshot: ResponseSnapshot): string | null {
  const focus = (snapshot.focusMessages ?? []).filter(message => !snapshot.focusAuthorId || message.authorId === snapshot.focusAuthorId);
  if (!focus.length) return null;
  return `Current turn: respond ONLY to ${focus.map(message => `${message.authorName} [message ${message.id}]`).join(", ")}.
Other people's messages are background for this turn, even if newer. Do not answer their separate questions or images in this response.
The Discord reply will attach to message ${snapshot.anchorMessageId ?? focus[0]?.id}. Keep your answer about this turn's sender and topic.`;
}
